import { useState, useEffect } from "react";

const MATRIX_GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789$#@%&";

export function MatrixText({
  text,
  delay = 0,
}: {
  text: string;
  delay?: number;
}): JSX.Element {
  const finalText = text.toLowerCase();
  const [display, setDisplay] = useState("");

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    let frame = 0;
    const totalFrames = 20;

    const animate = () => {
      if (frame > totalFrames) {
        setDisplay(finalText);
        return;
      }

      const current = finalText
        .split("")
        .map((char, i) => {
          if (frame > (i % 5) * 2 + 10) return char;
          return MATRIX_GLYPHS[
            Math.floor(Math.random() * MATRIX_GLYPHS.length)
          ];
        })
        .join("");

      setDisplay(current);
      frame++;
      timeout = setTimeout(animate, 50);
    };

    timeout = setTimeout(animate, delay);
    return () => clearTimeout(timeout);
  }, [finalText, delay]);

  return <span>{display}</span>;
}
