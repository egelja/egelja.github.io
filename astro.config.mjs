// @ts-check
import { defineConfig } from "astro/config";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import preact from "@astrojs/preact";
import mdx from "@astrojs/mdx";
import icon from "astro-icon";

import playformCompress from "@playform/compress";

// Built by egelja/resume and published to its rolling `latest` release.
const CV_RELEASE = "https://github.com/egelja/resume/releases/download/latest";
const CV_FILES = ["cv-Nikola_Maruszewski.pdf", "resume-Nikola_Maruszewski.pdf"];

/** @returns {import("astro").AstroIntegration} */
function downloadCV() {
  return {
    name: "download-cv",
    hooks: {
      "astro:config:done": async ({ logger }) => {
        for (const file of CV_FILES) {
          logger.info(`Downloading ${file}...`);
          const res = await fetch(`${CV_RELEASE}/${file}`);
          if (!res.ok) throw new Error(`${file} download failed: ${res.status}`);
          const out = new URL(`./public/${file}`, import.meta.url);
          writeFileSync(fileURLToPath(out), Buffer.from(await res.arrayBuffer()));
        }
        logger.info(`CV PDFs saved to public/`);
      },
    },
  };
}

// https://astro.build/config
export default defineConfig({
  site: "https://marusz.com",
  base: "/",
  trailingSlash: "always",

  integrations: [sitemap(), preact(), mdx(), icon(), downloadCV(), playformCompress()],

  vite: {
    plugins: [tailwindcss()],
  },
});