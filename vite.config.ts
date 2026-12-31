import { defineConfig } from "vite";
export default defineConfig({
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/private/**",
        "**/Archive/**",
        "**/supabase/**",
        "**/*.csv",
        "**/output.txt",
      ],
    },
  },
});
