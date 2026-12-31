(() => {
  const viewportWidth = window.innerWidth;
  const offenders = [...document.querySelectorAll("body *")]
    .map((element) => {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return {
        element,
        tag: element.tagName.toLowerCase(),
        id: element.id || "",
        className: typeof element.className === "string" ? element.className : "",
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
        viewportWidth,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        minWidth: style.minWidth,
        position: style.position,
        overflowX: style.overflowX
      };
    })
    .filter((item) => item.right > viewportWidth + 1);

  console.group("Circlo horizontal overflow audit (" + viewportWidth + "px)");
  if (offenders.length) {
    console.table(offenders.map(({ element, ...details }) => details));
    console.log("Elements to inspect:", offenders.map((item) => item.element));
  } else {
    console.info("No element extends beyond window.innerWidth.");
  }
  console.groupEnd();
  window.__CIRCLO_OVERFLOW_OFFENDERS__ = offenders.map(({ element, ...details }) => details);
  return offenders;
})();
