import { Phone, PhoneOff, Mic, MicOff, Monitor, MonitorUp } from 'lucide-react';
import { useWebRTC } from '../context/WebRTCContext';

export function VoiceCallModal() {
  const {
    isIncomingCall,
    incomingCaller,
    currentCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleScreenShare,
    isMuted,
    isScreenSharing,
  } = useWebRTC();

  if (!isIncomingCall && !currentCall) return null;

  if (isIncomingCall && incomingCaller) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
        <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-2xl bg-hiqu-elevated p-8 shadow-2xl">
          <div className="flex flex-col items-center gap-4">
            <div className="size-24 overflow-hidden rounded-full border-4 border-hiqu-accent">
              {incomingCaller.avatar ? (
                <img src={incomingCaller.avatar} alt={incomingCaller.name} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center bg-hiqu-panel text-3xl">
                  {incomingCaller.name[0]}
                </div>
              )}
            </div>
            <div className="text-center">
              <h2 className="text-2xl font-bold text-hiqu-text">{incomingCaller.name}</h2>
              <p className="text-sm text-hiqu-muted">Sesli arama geliyor...</p>
            </div>
          </div>
          
          <div className="flex gap-4">
            <button
              onClick={rejectCall}
              className="flex size-16 items-center justify-center rounded-full bg-red-600 text-white transition-transform hover:scale-110 hover:bg-red-700"
            >
              <PhoneOff className="size-8" />
            </button>
            <button
              onClick={acceptCall}
              className="flex size-16 items-center justify-center rounded-full bg-green-600 text-white transition-transform hover:scale-110 hover:bg-green-700"
            >
              <Phone className="size-8" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (currentCall && currentCall.status === 'active') {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-3 rounded-2xl bg-hiqu-elevated p-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-10 overflow-hidden rounded-full bg-hiqu-panel">
              {incomingCaller?.avatar ? (
                <img src={incomingCaller.avatar} alt={incomingCaller.name} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center text-lg">
                  {incomingCaller?.name[0] || '?'}
                </div>
              )}
            </div>
            <div>
              <p className="font-semibold text-hiqu-text">{incomingCaller?.name || 'Unknown'}</p>
              <p className="text-xs text-hiqu-muted">Sesli aramada</p>
            </div>
          </div>
          <button
            onClick={endCall}
            className="flex size-10 items-center justify-center rounded-full bg-red-600 text-white transition-transform hover:scale-110 hover:bg-red-700"
          >
            <PhoneOff className="size-5" />
          </button>
        </div>
        
        <div className="flex justify-center gap-2">
          <button
            onClick={toggleMute}
            className={`flex size-12 items-center justify-center rounded-full transition-transform hover:scale-110 ${
              isMuted ? 'bg-red-600 text-white' : 'bg-hiqu-panel text-hiqu-text hover:bg-hiqu-border'
            }`}
          >
            {isMuted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </button>
          <button
            onClick={toggleScreenShare}
            className={`flex size-12 items-center justify-center rounded-full transition-transform hover:scale-110 ${
              isScreenSharing ? 'bg-hiqu-accent text-white' : 'bg-hiqu-panel text-hiqu-text hover:bg-hiqu-border'
            }`}
          >
            {isScreenSharing ? <MonitorUp className="size-5" /> : <Monitor className="size-5" />}
          </button>
        </div>
      </div>
    );
  }

  return null;
}