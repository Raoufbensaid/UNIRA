import { SLOGAN } from '@unira/brand';
import { Logo, Mark } from '@unira/ui';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Logo className="h-9 w-auto self-start" />
        <div className="my-auto w-full max-w-sm py-12">{children}</div>
      </main>
      <aside aria-hidden className="relative hidden overflow-hidden bg-[#111318] text-[#F4F2ED] lg:block">
        {/* Le Noyau Optique, agrandi jusqu'à sortir du cadre. */}
        <Mark className="absolute top-1/2 left-1/2 w-[135%] max-w-none -translate-x-[38%] -translate-y-1/2 " />
        <p className="u-title absolute bottom-10 left-10 max-w-[14ch] bg-[#111318] p-4 text-2xl leading-tight">{SLOGAN}</p>
      </aside>
    </div>
  );
}
