import logoMarkDark from '../../assets/logo-mark-dark.png';
import logoMark from '../../assets/logo-mark.png';

/** The official PalMind mark (taken from the brand sheet) with the wordmark. */
export function Logo({
  size = 40,
  withText = true,
  onLight = false,
  arabic = false,
  className = '',
}: {
  size?: number;
  withText?: boolean;
  onLight?: boolean;
  arabic?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`} dir="ltr">
      <img src={onLight ? logoMark : logoMarkDark} alt="PalMind" style={{ height: size }} className="w-auto select-none" draggable={false} />
      {withText && (
        <span className="flex flex-col leading-none">
          <span className="font-extrabold tracking-[0.18em]" style={{ fontSize: size * 0.45 }}>
            <span className={onLight ? 'text-navy' : 'text-cream'}>PAL</span>
            <span className={onLight ? 'text-teal' : 'text-orange'}>MIND</span>
          </span>
          {arabic && (
            <span className={`mt-1 text-center font-bold ${onLight ? 'text-navy' : 'text-cream/90'}`} style={{ fontSize: size * 0.28 }} dir="rtl">
              العقل الفلسطيني
            </span>
          )}
        </span>
      )}
    </span>
  );
}
