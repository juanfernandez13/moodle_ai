import { isIP } from "node:net";

/** IPv4 as is; IPv4-mapped IPv6 as the IPv4; any other IPv6 as its /64 (whoever holds an address holds the whole /64). */
function group(address: string): string {
  if (isIP(address) === 4) return address;
  let text = address.toLowerCase().split("%")[0]!;
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted) {
    const [, head, a, b, c, d] = dotted.map((part, index) =>
      index > 1 ? Number(part) : part,
    ) as [string, string, number, number, number, number];
    text = `${head}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const front = head ? head.split(":") : [],
    back = tail ? tail.split(":") : [];
  const words = (
    tail === undefined
      ? front
      : [...front, ...Array<string>(8 - front.length - back.length).fill("0"), ...back]
  ).map((word) => parseInt(word, 16));
  if (words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff)
    return `${words[6]! >> 8}.${words[6]! & 255}.${words[7]! >> 8}.${words[7]! & 255}`;
  return `${words.slice(0, 4).map((word) => word.toString(16)).join(":")}::/64`;
}

/**
 * Who is asking, for per-client limits only (never for access control). Headers a caller can write are ignored unless
 * the deployment says a proxy it controls sets them: on Vercel the platform's own header, elsewhere only with
 * MOODLE_TRUST_PROXY=1; otherwise everybody shares the bucket "local".
 */
export function clientKey(
  headers: Headers,
  options: { vercel: boolean; trustProxy: boolean },
): string {
  const first = (name: string) => {
    const value = headers.get(name)?.split(",")[0]?.trim();
    return value && isIP(value) ? group(value) : undefined;
  };
  if (options.vercel) return first("x-vercel-forwarded-for") ?? "local";
  if (options.trustProxy)
    return first("x-real-ip") ?? first("x-forwarded-for") ?? "local";
  return "local";
}
