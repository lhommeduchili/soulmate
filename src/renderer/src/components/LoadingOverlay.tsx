import { MatrixText } from "./MatrixText";

interface Props {
  text: string;
}

export function LoadingOverlay({ text }: Props): JSX.Element {
  return (
    <div
      className="fixed inset-0 z-50 bg-app-bg nocturne-ground flex flex-col items-center justify-center p-8 text-center font-mono"
      role="status"
      aria-live="polite"
    >
      <div
        aria-hidden="true"
        className="contour-seal px-2.5 py-0.5 text-[11px] text-soul-cyan tracking-[0.25em] mb-4"
      >
        魂侶 ✥ 攻殻音響
      </div>
      <div className="text-xl text-soul-green mb-2 lowercase tracking-tighter flex items-center">
        <style>{`
                    @keyframes blink-cursor {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0; }
                    }
                    .blink-cursor {
                        animation: blink-cursor 1s step-end infinite;
                    }
                `}</style>
        <MatrixText text={text} />
        <span className="ml-[2px] w-3 h-5 bg-soul-green inline-block blink-cursor"></span>
      </div>
    </div>
  );
}
