// Content script for selecting and transforming a link
(() => {
  const highlightClass = "embed-select-highlight";
  const styleId = "embed-select-style";
  let currentEscHandler = null;

  function createStyle() {
    if (document.getElementById(styleId)) return;
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      a.${highlightClass} {
        outline: 3px solid #0060df;
        cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function clearHighlights() {
    document.querySelectorAll(`a.${highlightClass}`).forEach(a => {
      a.classList.remove(highlightClass);
      a.removeEventListener("click", linkClickHandler);
    });
    if (currentEscHandler) {
      window.removeEventListener("keydown", currentEscHandler);
      currentEscHandler = null;
    }
  }

  function linkClickHandler(event) {
    event.preventDefault();
    event.stopPropagation();

    const url = this.href;
    if (!url) return;

    browser.runtime.sendMessage({ action: "linkSelected", url });
    clearHighlights();
  }

  function hostMatchesRules(hostname, rules) {
    hostname = hostname.toLowerCase();
    return Object.keys(rules).some(ruleHost => {
      const normalizedRule = ruleHost.toLowerCase();
      return hostname === normalizedRule || hostname.endsWith("." + normalizedRule);
    });
  }

  function startSelection(rules) {
    createStyle();
    clearHighlights();

    const links = Array.from(document.querySelectorAll("a[href]")).filter(a => {
      try {
        const url = new URL(a.getAttribute("href"), location.origin);
        return hostMatchesRules(url.hostname, rules);
      } catch {
        return false;
      }
    });

    links.forEach(a => {
      a.classList.add(highlightClass);
      a.addEventListener("click", linkClickHandler);
    });

    currentEscHandler = (e) => {
      if (e.key === "Escape") {
        clearHighlights();
      }
    };
    window.addEventListener("keydown", currentEscHandler);
  }

  browser.runtime.onMessage.addListener((msg) => {
    if (msg.action === "startSelectLink") {
      if (msg.rules && Object.keys(msg.rules).length) {
        startSelection(msg.rules);
      } else {
        browser.storage.local.get("rules").then(d => {
          startSelection(d.rules || {});
        }).catch(() => startSelection({}));
      }
    }
  });
})();
