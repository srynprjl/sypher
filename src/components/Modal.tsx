// Modal — the app's standard dialog, built on the shadcn/ui Dialog primitive.
// Props API unchanged (open/onClose/title/subtitle/children/wide), so every
// modal in the app (auth, create/manage server, browse, onboarding) restyles
// through this single component.
import type { ReactNode } from "react";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "./ui/dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
}

export default function Modal({ open, onClose, title, subtitle, children, wide }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide={wide}>
        {/* ember accent line */}
        <div className="h-1 w-full bg-gradient-to-r from-accent via-rosex to-gold opacity-90" />
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-3 pr-6">
            <div className="min-w-0">
              <DialogTitle>{title}</DialogTitle>
              {subtitle && <DialogDescription className="mt-0.5">{subtitle}</DialogDescription>}
            </div>
          </div>
          <DialogCloseButton onClick={onClose} />
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
