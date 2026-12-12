import { CheckCircle2, X } from 'lucide-react';
import { useCart } from '../context/CartContext';

export function ToastContainer() {
  const { toasts, dismissToast, openDrawer } = useCart();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Известувања"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto rounded-lg bg-[#141210] border border-[#F26522]/60 shadow-2xl shadow-black/70 px-4 py-3 flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-[#F26522] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-white">{toast.message}</div>
            {toast.detail && (
              <div className="text-xs text-[#9B958F] truncate mt-0.5">{toast.detail}</div>
            )}
            {toast.showCartAction && (
              <button
                type="button"
                onClick={() => {
                  dismissToast(toast.id);
                  openDrawer();
                }}
                className="mt-1.5 text-xs font-semibold text-[#F26522] hover:text-[#FF7A38] cursor-pointer"
              >
                Отвори кошничка →
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Затвори известување"
            className="text-[#9B958F] hover:text-white cursor-pointer p-0.5"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
