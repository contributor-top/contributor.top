// Before the first paint and again after every client-side navigation (which replaces <html>'s attributes):
// the "js" class and the saved theme (light by default), with the color of the browser's own bar.
const applyTheme = () => {
  document.documentElement.classList.add("js");
  try {
    if (localStorage.getItem("theme") === "dark") {
      document.documentElement.dataset.theme = "dark";
      const bar = document.querySelector('meta[name="theme-color"]');
      bar?.setAttribute("content", bar.dataset.dark);
    }
  } catch {}
};
applyTheme();
document.addEventListener("astro:after-swap", applyTheme);
