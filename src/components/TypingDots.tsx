export default function TypingDots({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-1.5 px-4 pb-1 text-[13px] text-[#949ba4]">
      <span className="flex items-center gap-0.5">
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-[#b5bac1]" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-[#b5bac1] [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-[#b5bac1] [animation-delay:300ms]" />
      </span>
      <span>
        {count === 1 ? "Someone is typing" : `${count} people are typing`}
        {count >= 3 ? "…" : ""}
      </span>
    </div>
  );
}
