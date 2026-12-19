import type { CatalogueVendor } from '../domain/types';

// Checked with `npm run check:vendors`. Generated from a live probe of each vendor's /api/v2/summary.json on 2026-12-19.
// Statuspage-hosted pages are reached as <pageId>.statuspage.io so one egress rule covers them.
export const CATALOGUE_VERIFIED_ON = '2026-12-19';

export const CATALOGUE: readonly CatalogueVendor[] = [
  {
    "id": "airtable",
    "name": "Airtable",
    "category": "Business apps",
    "statusPageUrl": "https://status.airtable.com",
    "source": {
      "kind": "statuspage",
      "pageId": "5vv477bkm0kl"
    }
  },
  {
    "id": "anthropic",
    "name": "Anthropic",
    "category": "AI",
    "statusPageUrl": "https://status.claude.com",
    "formerHosts": ["status.anthropic.com"],
    "source": {
      "kind": "statuspage",
      "pageId": "tymt9n04zgry"
    }
  },
  {
    "id": "asana",
    "name": "Asana",
    "category": "Business apps",
    "statusPageUrl": "https://status.asana.com",
    "source": {
      "kind": "statuspage",
      "pageId": "w58858w0sjxx"
    }
  },
  {
    "id": "bitbucket",
    "name": "Bitbucket",
    "category": "Atlassian",
    "statusPageUrl": "https://bitbucket.status.atlassian.com",
    "source": {
      "kind": "statuspage",
      "pageId": "bqlf8qjztdtr"
    }
  },
  {
    "id": "box",
    "name": "Box",
    "category": "Storage",
    "statusPageUrl": "https://status.box.com",
    "source": {
      "kind": "statuspage",
      "pageId": "208q92hckwws"
    }
  },
  {
    "id": "circleci",
    "name": "CircleCI",
    "category": "Developer tools",
    "statusPageUrl": "https://status.circleci.com",
    "source": {
      "kind": "statuspage",
      "pageId": "6w4r0ttlx5ft"
    }
  },
  {
    "id": "clerk",
    "name": "Clerk",
    "category": "Identity",
    "statusPageUrl": "https://status.clerk.com",
    "source": {
      "kind": "domain",
      "domain": "status.clerk.com"
    }
  },
  {
    "id": "cloudflare",
    "name": "Cloudflare",
    "category": "Infrastructure",
    "statusPageUrl": "https://www.cloudflarestatus.com",
    "source": {
      "kind": "statuspage",
      "pageId": "yh6f0r4529hb"
    }
  },
  {
    "id": "cloudinary",
    "name": "Cloudinary",
    "category": "Media",
    "statusPageUrl": "https://status.cloudinary.com",
    "source": {
      "kind": "statuspage",
      "pageId": "d8rszhl2bj7r"
    }
  },
  {
    "id": "confluence",
    "name": "Confluence",
    "category": "Atlassian",
    "statusPageUrl": "https://confluence.status.atlassian.com",
    "source": {
      "kind": "statuspage",
      "pageId": "4g2my7tbhjsq"
    }
  },
  {
    "id": "digitalocean",
    "name": "DigitalOcean",
    "category": "Infrastructure",
    "statusPageUrl": "https://status.digitalocean.com",
    "source": {
      "kind": "statuspage",
      "pageId": "w4cz49tckxhp"
    }
  },
  {
    "id": "discord",
    "name": "Discord",
    "category": "Communications",
    "statusPageUrl": "https://discordstatus.com",
    "source": {
      "kind": "statuspage",
      "pageId": "srhpyqt94yxb"
    }
  },
  {
    "id": "docker",
    "name": "Docker",
    "category": "Developer tools",
    "statusPageUrl": "https://www.dockerstatus.com",
    "source": {
      "kind": "domain",
      "domain": "www.dockerstatus.com"
    }
  },
  {
    "id": "dropbox",
    "name": "Dropbox",
    "category": "Storage",
    "statusPageUrl": "https://status.dropbox.com",
    "source": {
      "kind": "statuspage",
      "pageId": "t34htyd6jblf"
    }
  },
  {
    "id": "elastic-cloud",
    "name": "Elastic Cloud",
    "category": "Observability",
    "statusPageUrl": "https://status.elastic.co",
    "source": {
      "kind": "statuspage",
      "pageId": "8wpbdv4sl8gv"
    }
  },
  {
    "id": "figma",
    "name": "Figma",
    "category": "Design",
    "statusPageUrl": "https://status.figma.com",
    "source": {
      "kind": "statuspage",
      "pageId": "rxpksf93ynw6"
    }
  },
  {
    "id": "fly-io",
    "name": "Fly.io",
    "category": "Hosting",
    "statusPageUrl": "https://status.flyio.net",
    "source": {
      "kind": "domain",
      "domain": "status.flyio.net"
    }
  },
  {
    "id": "github",
    "name": "GitHub",
    "category": "Developer tools",
    "statusPageUrl": "https://www.githubstatus.com",
    "source": {
      "kind": "statuspage",
      "pageId": "kctbh9vrtdwd"
    }
  },
  {
    "id": "grafana-cloud",
    "name": "Grafana Cloud",
    "category": "Observability",
    "statusPageUrl": "https://status.grafana.com",
    "source": {
      "kind": "statuspage",
      "pageId": "6r99zhljywjf"
    }
  },
  {
    "id": "hashicorp",
    "name": "HashiCorp",
    "category": "Infrastructure",
    "statusPageUrl": "https://status.hashicorp.com",
    "source": {
      "kind": "domain",
      "domain": "status.hashicorp.com"
    }
  },
  {
    "id": "hubspot",
    "name": "HubSpot",
    "category": "Business apps",
    "statusPageUrl": "https://status.hubspot.com",
    "source": {
      "kind": "statuspage",
      "pageId": "8b9w1wwq3g7d"
    }
  },
  {
    "id": "jira",
    "name": "Jira",
    "category": "Atlassian",
    "statusPageUrl": "https://jira-software.status.atlassian.com",
    "source": {
      "kind": "statuspage",
      "pageId": "7yh3h3y0c0x1"
    }
  },
  {
    "id": "jira-service-management",
    "name": "Jira Service Management",
    "category": "Atlassian",
    "statusPageUrl": "https://jira-service-management.status.atlassian.com",
    "source": {
      "kind": "statuspage",
      "pageId": "pv54g7ltsc24"
    }
  },
  {
    "id": "linear",
    "name": "Linear",
    "category": "Developer tools",
    "statusPageUrl": "https://linearstatus.com",
    "source": {
      "kind": "domain",
      "domain": "linearstatus.com"
    }
  },
  {
    "id": "mailgun",
    "name": "Mailgun",
    "category": "Communications",
    "statusPageUrl": "https://status.mailgun.com",
    "source": {
      "kind": "statuspage",
      "pageId": "6jp439mdyy0k"
    }
  },
  {
    "id": "mongodb-atlas",
    "name": "MongoDB Atlas",
    "category": "Data",
    "statusPageUrl": "https://status.mongodb.com",
    "source": {
      "kind": "statuspage",
      "pageId": "smhnl3lt74kc"
    }
  },
  {
    "id": "mux",
    "name": "Mux",
    "category": "Media",
    "statusPageUrl": "https://status.mux.com",
    "source": {
      "kind": "statuspage",
      "pageId": "jc3vs8tpcwsy"
    }
  },
  {
    "id": "netlify",
    "name": "Netlify",
    "category": "Hosting",
    "statusPageUrl": "https://www.netlifystatus.com",
    "source": {
      "kind": "statuspage",
      "pageId": "83dz7syz0j3x"
    }
  },
  {
    "id": "new-relic",
    "name": "New Relic",
    "category": "Observability",
    "statusPageUrl": "https://status.newrelic.com",
    "source": {
      "kind": "statuspage",
      "pageId": "nwg5xmnm9d17"
    }
  },
  {
    "id": "npm",
    "name": "npm",
    "category": "Developer tools",
    "statusPageUrl": "https://status.npmjs.org",
    "source": {
      "kind": "statuspage",
      "pageId": "wyvgptkd90hm"
    }
  },
  {
    "id": "openai",
    "name": "OpenAI",
    "category": "AI",
    "statusPageUrl": "https://status.openai.com",
    "source": {
      "kind": "domain",
      "domain": "status.openai.com"
    }
  },
  {
    "id": "plaid",
    "name": "Plaid",
    "category": "Payments",
    "statusPageUrl": "https://status.plaid.com",
    "source": {
      "kind": "domain",
      "domain": "status.plaid.com"
    }
  },
  {
    "id": "pusher",
    "name": "Pusher",
    "category": "Communications",
    "statusPageUrl": "https://status.pusher.com",
    "source": {
      "kind": "statuspage",
      "pageId": "p6t5x7tdq8yq"
    }
  },
  {
    "id": "render",
    "name": "Render",
    "category": "Hosting",
    "statusPageUrl": "https://status.render.com",
    "source": {
      "kind": "statuspage",
      "pageId": "tyfhm2rrt1tl"
    }
  },
  {
    "id": "resend",
    "name": "Resend",
    "category": "Communications",
    "statusPageUrl": "https://resend-status.com",
    "source": {
      "kind": "domain",
      "domain": "resend-status.com"
    }
  },
  {
    "id": "segment",
    "name": "Segment",
    "category": "Data",
    "statusPageUrl": "https://status.segment.com",
    "source": {
      "kind": "statuspage",
      "pageId": "yzw83vcxbysq"
    }
  },
  {
    "id": "sentry",
    "name": "Sentry",
    "category": "Observability",
    "statusPageUrl": "https://status.sentry.io",
    "source": {
      "kind": "statuspage",
      "pageId": "t687h3m0nh65"
    }
  },
  {
    "id": "shopify",
    "name": "Shopify",
    "category": "Commerce",
    "statusPageUrl": "https://www.shopifystatus.com",
    "source": {
      "kind": "statuspage",
      "pageId": "d33g96wd23dd"
    }
  },
  {
    "id": "snowflake",
    "name": "Snowflake",
    "category": "Data",
    "statusPageUrl": "https://status.snowflake.com",
    "source": {
      "kind": "statuspage",
      "pageId": "94s7z8vpy1n8"
    }
  },
  {
    "id": "supabase",
    "name": "Supabase",
    "category": "Data",
    "statusPageUrl": "https://status.supabase.com",
    "source": {
      "kind": "domain",
      "domain": "status.supabase.com"
    }
  },
  {
    "id": "trello",
    "name": "Trello",
    "category": "Atlassian",
    "statusPageUrl": "https://trello.status.atlassian.com",
    "source": {
      "kind": "statuspage",
      "pageId": "h5frqhb041yq"
    }
  },
  {
    "id": "twilio",
    "name": "Twilio",
    "category": "Communications",
    "statusPageUrl": "https://status.twilio.com",
    "source": {
      "kind": "statuspage",
      "pageId": "gpkpyklzq55q"
    }
  },
  {
    "id": "vercel",
    "name": "Vercel",
    "category": "Hosting",
    "statusPageUrl": "https://www.vercel-status.com",
    "source": {
      "kind": "statuspage",
      "pageId": "lvglq8h0mdyh"
    }
  },
  {
    "id": "zapier",
    "name": "Zapier",
    "category": "Business apps",
    "statusPageUrl": "https://status.zapier.com",
    "source": {
      "kind": "domain",
      "domain": "status.zapier.com"
    }
  },
  {
    "id": "zoom",
    "name": "Zoom",
    "category": "Communications",
    "statusPageUrl": "https://www.zoomstatus.com",
    "formerHosts": ["status.zoom.us"],
    "source": {
      "kind": "statuspage",
      "pageId": "14qjgk812kgk"
    }
  }
];
