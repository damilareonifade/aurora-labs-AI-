import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import ChatPanel from './ChatPanel';

/** The floating chat icon. The panel stays mounted once opened, so closing it loses nothing. */
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);

  return (
    <>
      {used && <ChatPanel hidden={!open} onClose={() => setOpen(false)} />}
      <button
        onClick={() => {
          setUsed(true);
          setOpen(!open);
        }}
        aria-label={open ? 'Close chat' : 'Chat with support'}
        aria-expanded={open}
        className="fixed right-5 bottom-5 z-40 w-14 h-14 rounded-full bg-accent text-accent-foreground shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
      >
        <MessageCircle size={26} />
      </button>
    </>
  );
}
