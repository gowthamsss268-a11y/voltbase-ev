import { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { Modal } from '@/src/components/common/Modal';

interface PWAInstallButtonProps {
  variant?: 'card' | 'compact';
}

export function PWAInstallButton({ variant = 'card' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled) return null;
  if (!canInstall && !isIOS) return null;

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
    } else if (isIOS) {
      setIosGuideOpen(true);
    }
  };

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{canInstall ? 'Install App' : 'Add to Home'}</span>
        </button>
        <IOSInstallModal open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-br from-[#EFF6FF] to-white p-4 flex items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0B1220]">Install VoltPath App</p>
            <p className="text-xs text-[#64748B] mt-0.5 leading-snug">
              Launch faster from your Home Screen with full-screen map view.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] active:scale-[0.98] transition-all shrink-0 cursor-pointer"
        >
          {canInstall ? 'Install' : 'How to Add'}
        </button>
      </div>
      <IOSInstallModal open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
}

function IOSInstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add VoltPath to Home Screen"
      description="Install VoltPath on your iPhone or iPad in Safari."
    >
      <ol className="space-y-4 text-sm text-[#111827]">
        <li className="flex items-start gap-3">
          <span className="h-7 w-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0 font-semibold text-xs">
            1
          </span>
          <div>
            <p className="font-medium">Tap the Safari Share button</p>
            <p className="text-xs text-[#64748B] mt-0.5 flex items-center gap-1">
              Look for <Share className="h-3.5 w-3.5 text-[#2563EB] inline" /> at the bottom or top of your browser bar.
            </p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="h-7 w-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0 font-semibold text-xs">
            2
          </span>
          <div>
            <p className="font-medium">Choose &ldquo;Add to Home Screen&rdquo;</p>
            <p className="text-xs text-[#64748B] mt-0.5 flex items-center gap-1">
              Scroll the share sheet and tap <PlusSquare className="h-3.5 w-3.5 text-[#2563EB] inline" /> Add to Home Screen.
            </p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="h-7 w-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0 font-semibold text-xs">
            3
          </span>
          <div>
            <p className="font-medium">Tap &ldquo;Add&rdquo; in the top corner</p>
            <p className="text-xs text-[#64748B] mt-0.5">
              VoltPath opens standalone without browser chrome and respects iOS safe areas.
            </p>
          </div>
        </li>
      </ol>
    </Modal>
  );
}
