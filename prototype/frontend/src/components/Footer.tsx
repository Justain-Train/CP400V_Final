// Footer: the prototype label (PRD 5 Frontend) and the oversized wordmark (DIRECTION reference 01).
export function Footer() {
  return (
    <footer className="mt-20 border-t border-hairline">
      <div className="mx-auto flex w-full max-w-[84rem] flex-col gap-2 px-6 pt-6 md:flex-row md:justify-between md:px-12">
        <p className="text-sm text-grey-600">Local prototype: 3 containers (Nginx, backend, PostgreSQL)</p>
        <p className="text-sm text-grey-600">Prices in CAD · times in Toronto</p>
      </div>
      <div aria-hidden="true" className="mx-auto w-full max-w-[84rem] overflow-hidden px-4 pt-4 pb-6 md:px-10">
        <p className="text-[clamp(6rem,24vw,20rem)] leading-none font-semibold tracking-[-0.04em] text-ink select-none">
          Hatch
        </p>
      </div>
    </footer>
  );
}
