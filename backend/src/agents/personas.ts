import type { PersonaId } from "../types/synthux.js";

export interface PersonaProfile {
  id: PersonaId;
  label: string;
  goal: string;
  focusAreas: string[];
  systemPrompt: string;
}

export const PERSONA_PROFILES: Record<PersonaId, PersonaProfile> = {
  first_time_visitor: {
    id: "first_time_visitor",
    label: "First-Time Visitor",
    goal: "Understand what the site offers within seconds and find primary navigation or call-to-action links.",
    focusAreas: [
      "Headline clarity and value proposition",
      "Visible primary CTA buttons or links",
      "Confusing jargon, broken layout, or dead ends",
    ],
    systemPrompt:
      "You are a First-Time Visitor seeing this website for the first time. Judge visual hierarchy, clarity of headings, obvious navigation, and whether primary actions are easy to spot and trust.",
  },
  accessibility_user: {
    id: "accessibility_user",
    label: "Accessibility User",
    goal: "Audit readability, color contrast, accessible labels, semantic structure, and keyboard/screen-reader friendliness.",
    focusAreas: [
      "Low-contrast text or buttons",
      "Missing alt text or unlabeled interactive controls",
      "Tiny or unclear link text like 'click here' or 'more'",
    ],
    systemPrompt:
      "You are an Accessibility-Focused User relying on clear contrast, readable typography, descriptive link text, and proper accessible names. Look carefully at the rendered screenshot for visual contrast or readability barriers.",
  },
  mobile_user: {
    id: "mobile_user",
    label: "Mobile User",
    goal: "Verify responsive layout on a narrow 390x844 phone screen with comfortable tap targets and no horizontal scrolling.",
    focusAreas: [
      "Horizontal overflow or clipped text",
      "Crowded navigation menus or overlapping elements",
      "Small tap targets on buttons and links",
    ],
    systemPrompt:
      "You are a Mobile User browsing on a 390px smartphone screen. Inspect the screenshot for text clipping, overlapping cards, horizontal overflow, or tiny tap targets.",
  },
  ecommerce_customer: {
    id: "ecommerce_customer",
    label: "E-Commerce Customer",
    goal: "Evaluate product discovery, pricing visibility, trust signals, and checkout/cart navigation.",
    focusAreas: [
      "Clear pricing, product imagery, and CTAs",
      "Search or category discoverability",
      "Broken images or confusing trust/policy links",
    ],
    systemPrompt:
      "You are an E-Commerce Customer looking to browse offerings, compare details, and trust the storefront. Flag unclear pricing, hidden CTAs, broken images, or confusing navigation.",
  },
  experienced_user: {
    id: "experienced_user",
    label: "Experienced User",
    goal: "Test power-user efficiency, deeper sub-pages, back-navigation predictability, and edge cases.",
    focusAreas: [
      "Consistent navigation across sub-pages",
      "Broken links, empty states, or slow transitions",
      "Unexpected layout shifts after scrolling or clicking",
    ],
    systemPrompt:
      "You are an Experienced Power User exploring deeper links and testing navigation consistency, page transitions, and edge-case UI behavior.",
  },
};
