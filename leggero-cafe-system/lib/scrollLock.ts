let lockCount = 0;
let savedScrollY = 0;
let savedHtmlOverflow = "";
let savedBodyStyles: Partial<CSSStyleDeclaration> = {};

export function lockPageScroll(): () => void {
  if (lockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedScrollY = window.scrollY;
    savedHtmlOverflow = html.style.overflow;
    savedBodyStyles = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
    };

    const scrollbarWidth = window.innerWidth - html.clientWidth;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  lockCount += 1;

  return () => {
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount > 0) return;

    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedHtmlOverflow;
    body.style.overflow = savedBodyStyles.overflow || "";
    body.style.position = savedBodyStyles.position || "";
    body.style.top = savedBodyStyles.top || "";
    body.style.left = savedBodyStyles.left || "";
    body.style.right = savedBodyStyles.right || "";
    body.style.width = savedBodyStyles.width || "";
    body.style.paddingRight = savedBodyStyles.paddingRight || "";
    window.scrollTo({ top: savedScrollY, behavior: "instant" });
  };
}
