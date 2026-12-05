/* Build-only adapter. Original modules and their DOM/animations stay intact. */
(function () {
  const ORIGIN = "https://linkx.invalid/";
  function install(win, url, referrer) {
    const host = win === window ? window.__LX : win.parent.__LX;
    win.__LX = host;
    let current = new URL(url, ORIGIN);
    const resolve = (value) => {
      let u = new URL(String(value), current);
      if (
        u.origin === "https://dohee916-alt.github.io" &&
        u.pathname.startsWith("/LinkX/")
      )
        u = new URL(u.pathname.slice(7) + u.search + u.hash, ORIGIN);
      return u;
    };
    function navigate(value, replace = false) {
      const target = resolve(value);
      if (
        target.pathname === current.pathname &&
        target.search === current.search &&
        target.hash !== current.hash
      ) {
        const oldURL = current.href;
        current = target;
        win.dispatchEvent(
          new win.HashChangeEvent("hashchange", {
            oldURL,
            newURL: target.href,
          }),
        );
        return;
      }
      if (
        win.parent !== win &&
        win.parent.linkxTransitionNavigate?.(target.href, win, replace)
      )
        return;
      if (win.parent === win) {
        host.navigateTop(target.href, replace);
        return;
      }
      host.render(win.frameElement, target.href, current.href, replace);
    }
    const loc = {
      assign: navigate,
      replace: (value) => navigate(value, true),
      reload: () =>
        win.frameElement
          ? host.render(win.frameElement, current.href, referrer, true)
          : host.reloadTop(),
      toString: () => current.href,
    };
    for (const field of [
      "href",
      "origin",
      "protocol",
      "host",
      "hostname",
      "port",
      "pathname",
      "search",
      "hash",
    ])
      Object.defineProperty(loc, field, {
        get: () => current[field],
        set: (v) => {
          if (field === "href") {
            navigate(v);
            return;
          }
          const u = new URL(current);
          u[field] = v;
          if (field === "hash" && u.hash === current.hash) return;
          navigate(u.href);
        },
      });
    Object.defineProperty(win, "__lxLocation", {
      configurable: true,
      get: () => loc,
      set: navigate,
    });
    Object.defineProperty(win.document, "__lxReferrer", {
      get: () => referrer || "",
    });
    win.__lxHistory = {
      back: () => host.back(win.frameElement),
      go: (n) => (n === -1 ? host.back(win.frameElement) : undefined),
      replaceState: (_s, _t, u) => {
        if (u) current = resolve(u);
      },
      pushState: (_s, _t, u) => {
        if (u) current = resolve(u);
      },
    };
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(win, name, {
        configurable: true,
        value: host.storage[name],
      });
    const resource = (value) => {
      if (!value || /^(data:|blob:|about:|#)/.test(String(value))) return value;
      const u = resolve(value),
        k = decodeURIComponent(u.pathname.slice(1));
      if (host.data.assets[k]) return host.data.assets[k];
      throw Error("Offline resource missing: " + u.href);
    };
    win.fetch = async (value) => {
      const u = resolve(value instanceof win.Request ? value.url : value),
        k = decodeURIComponent(u.pathname.slice(1));
      const data = host.data.assets[k];
      if (!data) throw Error("Offline fetch missing: " + u.href);
      const comma = data.indexOf(","),
        bytes = Uint8Array.from(atob(data.slice(comma + 1)), (c) =>
          c.charCodeAt(0),
        );
      return new win.Response(bytes, {
        status: 200,
        headers: { "Content-Type": data.slice(5, data.indexOf(";")) },
      });
    };
    const proto = win.HTMLIFrameElement.prototype,
      nativeSrc = Object.getOwnPropertyDescriptor(proto, "src");
    Object.defineProperty(proto, "src", {
      configurable: true,
      get() {
        return this.__lxURL || nativeSrc.get.call(this);
      },
      set(v) {
        if (v === "about:blank") {
          nativeSrc.set.call(this, v);
          return;
        }
        host.render(this, resolve(v).href, current.href);
      },
    });
    const setAttribute = win.Element.prototype.setAttribute;
    win.Element.prototype.setAttribute = function (name, value) {
      if (this instanceof win.HTMLIFrameElement && name === "src") {
        this.src = value;
        return;
      }
      if (
        ["src", "poster"].includes(name) &&
        !(this instanceof win.HTMLIFrameElement)
      )
        value = resource(value);
      return setAttribute.call(this, name, value);
    };
    for (const [klass, prop] of [
      [win.HTMLImageElement, "src"],
      [win.HTMLSourceElement, "src"],
      [win.HTMLMediaElement, "src"],
      [win.HTMLVideoElement, "poster"],
    ]) {
      const d = Object.getOwnPropertyDescriptor(klass.prototype, prop);
      if (d)
        Object.defineProperty(klass.prototype, prop, {
          configurable: true,
          get: d.get,
          set(v) {
            d.set.call(this, resource(v));
          },
        });
    }
    win.document.addEventListener(
      "click",
      (e) => {
        const a = e.target.closest?.("a[href]");
        if (!a) return;
        const u = resolve(a.getAttribute("href"));
        if (host.data.docs[u.pathname.slice(1)]) {
          e.preventDefault();
          if (a.target === "_blank") host.open(u.href);
          else navigate(u.href);
        }
      },
      true,
    );
    win.open = (value, target = "_blank", features) => {
      if (target === "_self") {
        navigate(value);
        return win;
      }
      return host.open(resolve(value).href, target, features);
    };
    win.document.addEventListener("DOMContentLoaded", () => {
      for (const f of win.document.querySelectorAll("iframe[src]"))
        if (!f.__lxURL && f.getAttribute("src") !== "about:blank")
          f.src = f.getAttribute("src");
    });
  }
  if (window.__LX_DATA) {
    const data = window.__LX_DATA;
    const entryURL = new URL(window.location.href);
    const launchRoute =
      entryURL.searchParams.get("linkx") ||
      new URLSearchParams(entryURL.hash.slice(1)).get("linkx");
    entryURL.searchParams.delete("linkx");
    entryURL.hash = "";
    const openWindow = window.open.bind(window);
    const realLocation = window.location,
      realHistory = window.history;
    delete window.__LX_DATA;
    function storage(name) {
      let native;
      try {
        native = window[name];
        native.setItem("__lx_probe", "1");
        native.removeItem("__lx_probe");
      } catch {
        native = null;
      }
      const mem = new Map();
      return new Proxy(
        {
          getItem: (k) =>
            native ? native.getItem(k) : (mem.get(String(k)) ?? null),
          setItem: (k, v) => {
            if (native) {
              try {
                native.setItem(k, String(v));
                return;
              } catch {
                try {
                  for (let i = 0; i < native.length; i++) {
                    const key = native.key(i);
                    mem.set(key, native.getItem(key));
                  }
                } catch {}
                native = null;
              }
            }
            mem.set(String(k), String(v));
          },
          removeItem: (k) => {
            native?.removeItem(k);
            mem.delete(String(k));
          },
          clear: () => {
            native?.clear();
            mem.clear();
          },
          key: (i) => (native ? native.key(i) : ([...mem.keys()][i] ?? null)),
          get length() {
            return native ? native.length : mem.size;
          },
        },
        {
          get: (o, k) => (k in o ? o[k] : o.getItem(k)),
          set: (o, k, v) => {
            o.setItem(k, v);
            return true;
          },
        },
      );
    }
    const stacks = new WeakMap();
    window.__LX = {
      data,
      install,
      storage: {
        localStorage: storage("localStorage"),
        sessionStorage: storage("sessionStorage"),
      },
      open(url, target = "_blank", features) {
        const route = new URL(url, ORIGIN);
        if (!data.docs[route.pathname.slice(1)])
          throw Error("Offline route missing: " + route.href);
        const entry = new URL(entryURL);
        entry.hash = "linkx=" + encodeURIComponent(route.href);
        return openWindow(entry.href, target, features);
      },
      navigateTop(url, replace) {
        const entry = new URL(entryURL);
        entry.searchParams.set("linkx", url);
        if (replace) realLocation.replace(entry.href);
        else realLocation.assign(entry.href);
      },
      reloadTop() {
        realLocation.reload();
      },
      render(frame, url, referrer = "", replace = false) {
        const u = new URL(url, ORIGIN),
          doc = data.docs[decodeURIComponent(u.pathname.slice(1))]?.replace(
            /LX_ASSET_([a-f0-9]{64})_END/g,
            (_, id) => data.pool[id],
          );
        if (!doc) throw Error("Offline route missing: " + u.href);
        const script =
          "<script>parent.__LX.install(window," +
          JSON.stringify(u.href).replace(/</g, "\\u003c") +
          "," +
          JSON.stringify(referrer).replace(/</g, "\\u003c") +
          ");<\/script>";
        const source = doc.replace(/<head>/i, "<head>" + script);
        if (!frame) {
          document.open();
          document.write(
            source.replace("parent.__LX.install", "window.__LX.install"),
          );
          document.close();
          return;
        }
        const previous = frame.ownerDocument.querySelector("#phone");
        const inherited =
          previous && previous !== frame && frame.id !== "splashOverlay"
            ? stacks.get(previous)
            : null;
        const stack = stacks.get(frame) || [...(inherited || [])];
        if (!replace) stack.push(u.href);
        else if (stack.length) stack[stack.length - 1] = u.href;
        stacks.set(frame, stack);
        frame.__lxURL = u.href;
        frame.srcdoc = source;
      },
      back(frame) {
        if (!frame) {
          realHistory.back();
          return;
        }
        const s = stacks.get(frame);
        if (s?.length > 1) {
          s.pop();
          this.render(frame, s.at(-1), "", true);
        }
      },
      start() {
        this.render(null, launchRoute || ORIGIN + "index.html");
      },
    };
  }
})();
