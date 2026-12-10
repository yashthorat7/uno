export function PatternBackdrop({ contained = false, subtle = false }) {
  const pos = contained ? 'absolute' : 'fixed';
  return (
    <div
      className={`${pos} inset-0 pointer-events-none overflow-hidden bg-[#F6F7FB]`}
      aria-hidden="true"
    >
      <div className={`${subtle ? 'block' : 'hidden md:block'} ${pos} inset-0 overflow-hidden`}>
        <div className="blob-a absolute -top-28 -left-36 w-[36vw] max-w-[540px] aspect-square rounded-full bg-[#E53935]/[0.075] blur-[90px]" />
        <div className="blob-b absolute -bottom-32 -left-24 w-[32vw] max-w-[460px] aspect-square rounded-full bg-[#F7B500]/[0.095] blur-[90px]" />
        <div className="blob-b absolute -top-24 -right-32 w-[34vw] max-w-[500px] aspect-square rounded-full bg-[#1E88E5]/[0.075] blur-[90px]" />
        <div className="blob-a absolute -bottom-36 -right-28 w-[34vw] max-w-[480px] aspect-square rounded-full bg-[#43A047]/[0.08] blur-[90px]" />
      </div>

      <div className={`${pos} inset-0 overflow-hidden fade-mask`}>
        <div
          className={`w-[calc(100%+180px)] h-[calc(100%+180px)] ${
            subtle ? 'opacity-[0.05]' : 'opacity-[0.04]'
          } drift bg-[#1E202B]`}
          style={{
            WebkitMaskImage: 'url(/svg/art/pattern-tile.svg)',
            maskImage: 'url(/svg/art/pattern-tile.svg)',
            WebkitMaskRepeat: 'repeat',
            maskRepeat: 'repeat',
            WebkitMaskSize: '180px 180px',
            maskSize: '180px 180px'
          }}
        />
      </div>
    </div>
  );
}
