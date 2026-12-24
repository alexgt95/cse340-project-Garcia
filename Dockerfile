FROM node:24-slim

RUN corepack enable && corepack prepare pnpm@12.4.1 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY . .

EXPOSE 3000

# node directly (not npm/pnpm) so SIGTERM reaches the process
CMD ["node", "--env-file-if-exists=.env", "server.js"]
