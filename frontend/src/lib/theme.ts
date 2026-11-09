/** Where the person's Light / Dark choice is saved in this browser. */
export const THEME_KEY = "nextstep-theme";

/** Runs in <head> before the page paints, so a saved theme never flashes the wrong colours. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
