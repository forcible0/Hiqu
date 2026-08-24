import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import SimplePeer from 'simple-peer';
import { supabase } from '../lib/supabase';
import type { User } from '../types';

interface VoiceCall {
  id: string;
  callerId: string;
  receiverId: string;
  channelId?: string;
  groupDmId?: string;
  status: 'pending' | 'active' | 'ended' | 'rejected';
  createdAt: string;
  endedAt?: string;
}

interface WebRTCContextType {
  currentCall: VoiceCall | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isScreenSharing: boolean;
  isIncomingCall: boolean;
  incomingCaller: User | null;
  startCall: (receiverId: string, channelId?: string, groupDmId?: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleScreenShare: () => void;
}

const WebRTCContext = createContext<WebRTCContextType | undefined>(undefined);

export function WebRTCProvider({ children }: { children: React.ReactNode }) {
  const [currentCall, setCurrentCall] = useState<VoiceCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isIncomingCall, setIsIncomingCall] = useState(false);
  const [incomingCaller, setIncomingCaller] = useState<User | null>(null);
  
  const peerRef = useRef<SimplePeer.Instance | null>(null);
  const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');

  // Subscribe to voice call signals
  useEffect(() => {
    const channel = supabase
      .channel('voice-calls')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'voice_calls',
      }, (payload) => {
        const call = payload.new as VoiceCall;
        if (call.receiverId === currentUser.id && call.status === 'pending') {
          setIsIncomingCall(true);
          setCurrentCall(call);
          // Load caller info
          loadCallerInfo(call.callerId);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'voice_calls',
      }, (payload) => {
        const call = payload.new as VoiceCall;
        if (currentCall?.id === call.id) {
          setCurrentCall(call);
          if (call.status === 'ended' || call.status === 'rejected') {
            cleanup();
          }
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser.id, currentCall?.id]);

  // Subscribe to signaling
  useEffect(() => {
    if (!currentCall) return;

    const channel = supabase
      .channel(`call-signals-${currentCall.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'voice_call_signals',
        filter: `call_id=eq.${currentCall.id}`,
      }, async (payload) => {
        const signal = payload.new;
        if (signal.sender_id === currentUser.id) return; // Ignore own signals

        if (peerRef.current) {
          peerRef.current.signal(signal.signal_data);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentCall?.id, currentUser.id]);

  const loadCallerInfo = async (callerId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', callerId)
      .single();
    
    if (data) {
      setIncomingCaller(data as User);
    }
  };

  const sendSignal = async (signalType: string, signalData: any) => {
    if (!currentCall) return;

    await supabase.from('voice_call_signals').insert({
      call_id: currentCall.id,
      sender_id: currentUser.id,
      signal_type: signalType,
      signal_data: signalData,
    });
  };

  const createPeer = (initiator: boolean) => {
    const peer = new SimplePeer({
      initiator,
      trickle: false,
      stream: localStream!,
    });

    peer.on('signal', async (data) => {
      await sendSignal('signal', data);
    });

    peer.on('stream', (stream) => {
      setRemoteStream(stream);
    });

    peer.on('error', (err) => {
      console.error('WebRTC error:', err);
    });

    peerRef.current = peer;
    return peer;
  };

  const startCall = useCallback(async (receiverId: string, channelId?: string, groupDmId?: string) => {
    try {
      // Get user media
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setLocalStream(stream);

      // Create call record
      const { data, error } = await supabase
        .from('voice_calls')
        .insert({
          caller_id: currentUser.id,
          receiver_id: receiverId,
          channel_id: channelId,
          group_dm_id: groupDmId,
          status: 'pending',
        })
        .select()
        .single();

      if (error) throw error;

      setCurrentCall(data);
      setIsIncomingCall(false);

      // Create peer
      const peer = createPeer(true);
      peerRef.current = peer;

    } catch (error) {
      console.error('Error starting call:', error);
      cleanup();
    }
  }, [currentUser.id]);

  const acceptCall = useCallback(async () => {
    if (!currentCall || !localStream) {
      // Get user media first
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setLocalStream(stream);
    }

    try {
      // Update call status
      await supabase
        .from('voice_calls')
        .update({ status: 'active' })
        .eq('id', currentCall.id);

      // Create peer (not initiator)
      const peer = createPeer(false);
      peerRef.current = peer;

      setIsIncomingCall(false);
    } catch (error) {
      console.error('Error accepting call:', error);
      cleanup();
    }
  }, [currentCall, localStream]);

  const rejectCall = useCallback(async () => {
    if (!currentCall) return;

    await supabase
      .from('voice_calls')
      .update({ status: 'rejected', ended_at: new Date().toISOString() })
      .eq('id', currentCall.id);

    cleanup();
  }, [currentCall]);

  const endCall = useCallback(async () => {
    if (!currentCall) return;

    await supabase
      .from('voice_calls')
      .update({ status: 'ended', ended_at: new Date().toISOString() })
      .eq('id', currentCall.id);

    cleanup();
  }, [currentCall]);

  const toggleMute = useCallback(() => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  }, [localStream]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      // Stop screen sharing
      if (localStream) {
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.stop();
          localStream.removeTrack(videoTrack);
        }
      }
      setIsScreenSharing(false);
    } else {
      // Start screen sharing
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        if (localStream) {
          const videoTrack = screenStream.getVideoTracks()[0];
          localStream.addTrack(videoTrack);
          
          if (peerRef.current) {
            peerRef.current.addTrack(videoTrack, screenStream);
          }
        }
        setIsScreenSharing(true);

        videoTrack.onended = () => {
          setIsScreenSharing(false);
        };
      } catch (error) {
        console.error('Error starting screen share:', error);
      }
    }
  }, [isScreenSharing, localStream]);

  const cleanup = () => {
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      setLocalStream(null);
    }
    setRemoteStream(null);
    setCurrentCall(null);
    setIsIncomingCall(false);
    setIncomingCaller(null);
    setIsMuted(false);
    setIsScreenSharing(false);
  };

  return (
    <WebRTCContext.Provider
      value={{
        currentCall,
        localStream,
        remoteStream,
        isMuted,
        isScreenSharing,
        isIncomingCall,
        incomingCaller,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
        toggleMute,
        toggleScreenShare,
      }}
    >
      {children}
    </WebRTCContext.Provider>
  );
}

export function useWebRTC() {
  const context = useContext(WebRTCContext);
  if (context === undefined) {
    throw new Error('useWebRTC must be used within a WebRTCProvider');
  }
  return context;
}