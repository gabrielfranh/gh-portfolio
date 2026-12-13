import { useState, useEffect } from "react";
import "../../styles/components/home/Typewriter.css";

interface TypewriterProps {
  text: string;
  delay?: number;
  repeat?: boolean;
  onComplete?: () => void;
}

function TypingText({ text, delay = 100, repeat = false, onComplete }: TypewriterProps) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (index < text.length) {
      const timer = setTimeout(() => setIndex((value) => value + 1), delay);
      return () => clearTimeout(timer);
    }
    if (repeat && text.length) {
      const timer = setTimeout(() => setIndex(0), 2000);
      return () => clearTimeout(timer);
    }
    onComplete?.();
  }, [index, text, delay, repeat, onComplete]);
  return <span>{text.slice(0, index)}<span className="blinking-cursor" /></span>;
}

export default function Typewriter(props: TypewriterProps) {
  return <TypingText key={`${props.text}:${props.delay}:${props.repeat}`} {...props} />;
}
