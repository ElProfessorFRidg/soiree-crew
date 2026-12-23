import { describe, expect, it } from "vitest";

declare global {
  interface ImportMeta {
    glob<T>(pattern: string, options: { query: string; import: string; eager: true }): Record<string, T>;
  }
}

const sources = import.meta.glob<string>("../../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

const START = /^(?:export )?(?:default )?(?:function (\w+)|const (\w+) = (?:memo\(|forwardRef\()?(?:function|\())/;
const HOOK = /(?<![\w.])use[A-Z]\w*(?=[(<])/;

/**
 * Hooks behind a return that only some renders reach: React counts them, and the next render crashes
 * the screen (error 310). Read from the layout of the code: a component's own statements sit at two spaces.
 */
function lateHooks(file: string, text: string): string[] {
  const late: string[] = [];
  let rendered = false;
  let left = false;
  let inIf = false;
  text.split("\n").forEach((line, index) => {
    const start = START.exec(line);
    if (start) {
      rendered = /^(?:[A-Z]|use[A-Z])/.test(start[1] ?? start[2] ?? "");
      left = false;
      inIf = false;
      return;
    }
    if (!rendered) return;
    const own = /^ {2}\S/.test(line);
    if (own) inIf = /^ {2}(?:if \(|\} else)/.test(line);
    const hook = HOOK.exec(line);
    if (hook && ((left && own) || (inIf && /^ {4}(?:const|use)/.test(line)))) late.push(`${file}:${index + 1} ${hook[0]}`);
    if (inIf && /^ {2}if \(.*\) return\b|^ {4}return\b/.test(line)) left = true;
  });
  return late;
}

describe("the order of hooks", () => {
  it("sees a hook behind an early return, and only that", () => {
    const page = (...lines: string[]) => ["export function Page() {", ...lines.map((l) => `  ${l}`), "}"].join("\n");
    expect(lateHooks("page", page("const a = useA();", "if (!a) return null;", "const b = useB();"))).toEqual(["page:4 useB"]);
    expect(lateHooks("page", page("if (!a) {", "  return <View />;", "}", "useEffect(() => {"))).toEqual(["page:5 useEffect"]);
    expect(lateHooks("page", page("if (a) {", "  const b = useB();", "}"))).toEqual(["page:3 useB"]);
    expect(lateHooks("page", page("useEffect(() => {", "  if (!a) return;", "}, []);", "const b = useB();", "if (!b) return null;", "return b;"))).toEqual([]);
  });

  it("is the same at every render of every screen", () => {
    const files = Object.entries(sources).filter(([file]) => !file.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(300);
    expect(files.flatMap(([file, text]) => lateHooks(file, text))).toEqual([]);
  });
});
