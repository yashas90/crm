import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background md:grid-cols-2">
      <section className="flex flex-col justify-center gap-6 border-b border-border bg-card px-8 py-12 md:border-b-0 md:border-r md:px-12">
        <Image
          src="/brand/logo.png"
          alt="PropNinja"
          width={280}
          height={80}
          className="h-auto w-64 max-w-full object-contain"
          priority
        />
        <div className="max-w-sm">
          <p className="text-lg font-semibold text-[#204060] dark:text-white">
            Real estate CRM for closers
          </p>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-slate-400">
            Leads, calls, and site visits for the channel partner desk.
          </p>
        </div>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">{children}</div>
      </section>
    </div>
  );
}
