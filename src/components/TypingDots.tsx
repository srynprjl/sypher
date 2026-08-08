export default function TypingDots({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-1.5 px-3 pb-0.5 text-xs text-dim">
      <span className="flex items-center gap-0.5">
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent [animation-delay:300ms]" />
      </span>
      <span>
        {count === 1 ? "Someone is typing" : `${count} people are typing`}
        {count >= 3 ? "…" : ""}
      </span>
    </div>
  );
}
