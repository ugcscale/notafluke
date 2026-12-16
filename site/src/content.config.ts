import { defineCollection, z } from "astro:content";
import { docsLoader } from "@astrojs/starlight/loaders";
import { docsSchema } from "@astrojs/starlight/schema";

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      extend: z.object({
        /** Show the one commercial box at the end of the page (docs/spec/cta.md). */
        cta: z.boolean().default(false),
        /** Format pages only: the taxonomy id, its status and evidence level. */
        format_id: z
          .string()
          .regex(/^[a-z_]+$/)
          .optional(),
        evidence: z.enum(["A", "B", "C"]).optional(),
        lastReviewed: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      }),
    }),
  }),
};
