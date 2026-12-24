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
    "url": "pwa-512x512.png",
    "revision": "48c4bc308bfbeec73f29a7c031e92726"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d1772d355e541dac57ce50821554909f"
  }, {
    "url": "index.html",
    "revision": "4da5234eccccbb17d7c8ad34124993b4"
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
    "url": "assets/web-DMigxuue.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-CtfQ24xT.js",
    "revision": null
  }, {
    "url": "assets/vendor-motion-BAoIG7_P.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-CyNdnfp3.js",
    "revision": null
  }, {
    "url": "assets/usePlayerCustomization-BUwfKoBU.js",
    "revision": null
  }, {
    "url": "assets/smartPlaylists-CtLGblV_.js",
    "revision": null
  }, {
    "url": "assets/searchEngine-DPNxFcZb.js",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-DUjHZjTj.js",
    "revision": null
  }, {
    "url": "assets/nativeSaveFile-C765mFD8.js",
    "revision": null
  }, {
    "url": "assets/index-xcNSbpkM.js",
    "revision": null
  }, {
    "url": "assets/index-DLcEupDe.css",
    "revision": null
  }, {
    "url": "assets/WavyProgressBar-D_8zxJ9v.js",
    "revision": null
  }, {
    "url": "assets/TrackRow-Dkxq8wSW.js",
    "revision": null
  }, {
    "url": "assets/ThreeVisualizerStage-1-Gk2qqw.js",
    "revision": null
  }, {
    "url": "assets/SmartLibraryView-SwxYOW8r.js",
    "revision": null
  }, {
    "url": "assets/SettingsView-Ctfpwp52.js",
    "revision": null
  }, {
    "url": "assets/SearchView-DHdhKue6.js",
    "revision": null
  }, {
    "url": "assets/QueueDrawer-CdqCPb5q.js",
    "revision": null
  }, {
    "url": "assets/PlaylistsView-Dz5aj6Gu.js",
    "revision": null
  }, {
    "url": "assets/PlaylistDetailView-C2kzxXhD.js",
    "revision": null
  }, {
    "url": "assets/LyricsModal-WywL7VLT.js",
    "revision": null
  }, {
    "url": "assets/HistoryView-BRxsjlNn.js",
    "revision": null
  }, {
    "url": "assets/FullPlayerModal-f51PjwuM.js",
    "revision": null
  }, {
    "url": "assets/FavoritesView-q7oawOJ9.js",
    "revision": null
  }, {
    "url": "assets/EqualizerModal-Cea_1i84.js",
    "revision": null
  }, {
    "url": "assets/DownloadsView-Dxsu-bXj.js",
    "revision": null
  }, {
    "url": "assets/DiscoverView-B01IFJM6.js",
    "revision": null
  }, {
    "url": "assets/ArtistDetailView-BjljHnmp.js",
    "revision": null
  }, {
    "url": "assets/AnalyticsView-D2RTXYjT.js",
    "revision": null
  }, {
    "url": "assets/AlbumDetailView-C5bHrO7u.js",
    "revision": null
  }, {
    "url": "assets/AddToPlaylistModal-BHHkbtZs.js",
    "revision": null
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
