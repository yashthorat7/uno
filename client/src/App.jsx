import { UNO_HEX } from '@uno/shared';

export default function App() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#140F0D] p-6">
      <div
        className="rounded-2xl border-4 border-[#140F0D] px-8 py-5 text-center shadow-[6px_6px_0_#140F0D]"
        style={{ backgroundColor: UNO_HEX.red }}
      >
        <h1 className="text-3xl font-black tracking-tight text-[#FBC02D]">UNO WEB</h1>
      </div>
    </main>
  );
}
