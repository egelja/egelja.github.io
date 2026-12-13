import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import { parsePub, formatIEEE, formatACM, cleanBibtex } from "./lib/bibtex";

const news = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/news" }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    type: z.enum(["paper", "talk", "award", "position"]),
    details: z.array(z.string()).optional(),
  }),
});

const pubs = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/pubs" }),
  schema: z
    .object({
      // Source of truth for title, authors, date, venue, DOI and arXiv.
      bibtex: z.string(),
      // Optional display override for the venue line.
      venue: z.string().optional(),
      pdf: z.string().optional(),
      badges: z
        .array(
          z.enum([
            "acm-available",
            "acm-functional",
            "acm-reusable",
            "acm-reproduced",
            "acm-replicated",
          ]),
        )
        .optional(),
      equalContributorIndices: z.array(z.number()).optional(),
      // Short name for links to this paper: marusz.com/pubs#<anchor>.
      anchor: z.string().regex(/^[a-z0-9-]+$/, "lowercase letters, digits and hyphens only"),
    })
    .transform(({ bibtex, venue, ...rest }) => {
      const p = parsePub(bibtex);
      return {
        ...rest,
        title: p.title,
        authors: p.authors,
        date: p.date,
        venue: venue ?? p.venue,
        doi: p.doi,
        arxiv: p.arxiv,
        bibtex: cleanBibtex(bibtex),
        // Text segments (some italic), rendered on the page and copied as plain text.
        citations: { ieee: formatIEEE(p), acm: formatACM(p) },
      };
    }),
});

const projects = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/projects" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string(),
      date: z.coerce.date(),
      image: image().optional(),
      tags: z.array(z.string()).optional(),
      url: z.string().optional(),
      draft: z.boolean().default(false),
    }),
});

const blog = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    description: z.string(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { news, pubs, projects, blog };
