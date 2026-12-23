import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onCommit: (next: string) => void;
};

export function SearchInput({ value, onCommit, onCompositionStart, onCompositionEnd, ...rest }: Props) {
  const [text, setText] = useState(value);
  const composing = useRef(false);

  useEffect(() => {
    if (!composing.current) setText(value);
  }, [value]);

  return (
    <input
      {...rest}
      type="search"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        if (!composing.current) onCommit(event.target.value);
      }}
      onCompositionStart={(event) => {
        composing.current = true;
        onCompositionStart?.(event);
      }}
      onCompositionEnd={(event) => {
        composing.current = false;
        setText(event.currentTarget.value);
        onCommit(event.currentTarget.value);
        onCompositionEnd?.(event);
      }}
    />
  );
}
