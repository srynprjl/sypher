export default function TypingDots({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-1.5 px-4 pb-1 text-xs text-accent/90">
      <span className="flex items-center gap-0.5">
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-accent [animation-delay:300ms]" />
      </span>
      <span className="italic">
        {count === 1 ? "Someone is typing" : `${count} people are typing`}
        {count >= 3 ? "…" : ""}
      </span>
    </div>
  );
}
