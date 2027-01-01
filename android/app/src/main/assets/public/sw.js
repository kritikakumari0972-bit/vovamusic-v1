/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-cd5fc262'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "89eb69c0f8240c3c1fc5483be937a83f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "48c4bc308bfbeec73f29a7c031e92726"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d1772d355e541dac57ce50821554909f"
  }, {
    "url": "index.html",
    "revision": "813b95971690748664662db291be9c6f"
  }, {
    "url": "icon.svg",
    "revision": "cd989b13061b8765804a90b4d8640d91"
  }, {
    "url": "favicon.ico",
    "revision": "0b668468b35255df19c050fb77bd76c7"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "eb6d5a0de278831e9d8ee7c1c117c581"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-CjxPNNAg.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-CtfQ24xT.js",
    "revision": null
  }, {
    "url": "assets/vendor-motion-BAoIG7_P.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-Di3auxGa.js",
    "revision": null
  }, {
    "url": "assets/smartPlaylists-CtLGblV_.js",
    "revision": null
  }, {
    "url": "assets/searchEngine-uYFNaKjj.js",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-DUjHZjTj.js",
    "revision": null
  }, {
    "url": "assets/nativeSaveFile-DwqX9Ejt.js",
    "revision": null
  }, {
    "url": "assets/index-QPwhBsQK.js",
    "revision": null
  }, {
    "url": "assets/index-JfSz5Fvx.css",
    "revision": null
  }, {
    "url": "assets/TrackRow-o0aYBaGI.js",
    "revision": null
  }, {
    "url": "assets/ThreeVisualizerStage-CaKR1oTh.js",
    "revision": null
  }, {
    "url": "assets/SmartLibraryView-DsmbJS_b.js",
    "revision": null
  }, {
    "url": "assets/SettingsView-D7vfop3D.js",
    "revision": null
  }, {
    "url": "assets/SearchView-BBoTIXn8.js",
    "revision": null
  }, {
    "url": "assets/QueueDrawer-vFyYVdCc.js",
    "revision": null
  }, {
    "url": "assets/PlaylistsView-BuqNv2qk.js",
    "revision": null
  }, {
    "url": "assets/PlaylistDetailView-ByPf2-Fd.js",
    "revision": null
  }, {
    "url": "assets/HistoryView-DE8gzV2V.js",
    "revision": null
  }, {
    "url": "assets/FullPlayerModal-CnqkcZam.js",
    "revision": null
  }, {
    "url": "assets/FavoritesView-BOZHyGKp.js",
    "revision": null
  }, {
    "url": "assets/EqualizerModal-CoII4AlD.js",
    "revision": null
  }, {
    "url": "assets/DownloadsView-BW63AEi_.js",
    "revision": null
  }, {
    "url": "assets/DiscoverView-B6tqXHcD.js",
    "revision": null
  }, {
    "url": "assets/ArtistDetailView-BaGjVONP.js",
    "revision": null
  }, {
    "url": "assets/AnalyticsView-BjqsD8uO.js",
    "revision": null
  }, {
    "url": "assets/AlbumDetailView-8Aj9gEFQ.js",
    "revision": null
  }, {
    "url": "assets/AddToPlaylistModal-DZ-mVySj.js",
    "revision": null
  }, {
    "url": "icon.svg",
    "revision": "cd989b13061b8765804a90b4d8640d91"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d1772d355e541dac57ce50821554909f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "48c4bc308bfbeec73f29a7c031e92726"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "89eb69c0f8240c3c1fc5483be937a83f"
  }, {
    "url": "manifest.webmanifest",
    "revision": "5640cd8c3e863534e490f8ec2bc537a2"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/manifest\.webmanifest$/]
  }));
  workbox.registerRoute(/^\/api\//i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-stylesheets",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-webfonts",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/(?:c\.saavncdn\.com|e-cdns-images\.dzcdn\.net|is\d+-ssl\.mzstatic\.com|i\.ytimg\.com|lh3\.googleusercontent\.com)\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "artwork-images-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 160,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
