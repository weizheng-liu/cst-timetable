/**
 * Canvas の本文（教員が書いた HTML）を安全に表示するための掃除。
 * 許可したタグだけ残し、属性は a の href だけ。画像は Canvas のログインが要るので「画像」リンクに置き換える。
 */
const KEEP = new Set(["P", "BR", "B", "STRONG", "I", "EM", "U", "S", "UL", "OL", "LI", "A", "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "BLOCKQUOTE", "PRE", "CODE", "HR", "SUB", "SUP", "SPAN", "DIV"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT", "LINK", "META", "SVG", "MATH", "VIDEO", "AUDIO", "NOSCRIPT", "TEMPLATE"]);

export function safeHref(href: string | null, origin: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, origin);
    return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:" ? u.href : null;
  } catch {
    return null;
  }
}

export function sanitizeHtml(html: string, origin = "https://nu.instructure.com", imgLabel = "画像"): string {
  if (!html.trim() || typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  const walk = (el: Element) => {
    for (const ch of [...el.children]) {
      const tag = ch.tagName;
      if (DROP.has(tag)) {
        ch.remove();
        continue;
      }
      if (tag === "IMG") {
        const src = safeHref(ch.getAttribute("src"), origin);
        const a = doc.createElement("a");
        a.textContent = `[${ch.getAttribute("alt")?.trim() || imgLabel}]`;
        if (src) a.setAttribute("href", src);
        ch.replaceWith(a);
        walk2(a);
        continue;
      }
      walk(ch);
      if (!KEEP.has(tag)) {
        ch.replaceWith(...ch.childNodes);
        continue;
      }
      walk2(ch);
    }
  };
  const walk2 = (el: Element) => {
    const href = el.tagName === "A" ? safeHref(el.getAttribute("href"), origin) : null;
    for (const at of [...el.attributes]) el.removeAttribute(at.name);
    if (el.tagName === "A") {
      if (href) {
        el.setAttribute("href", href);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    }
  };
  walk(root);
  return root.innerHTML;
}
