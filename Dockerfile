# Dockerfile — Multi-stage build for NexDesk
# Stage 1: Build dependencies and frontend
FROM node:24-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (including dev for build)
RUN npm ci --ignore-scripts --no-audit --no-fund

# Copy source code
COPY . .

# Download embedding model (optional, can be done at runtime)
# RUN node scripts/download-model.mjs

# Stage 2: Production image
FROM node:24-alpine AS runner

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S nexdesk && \
    adduser -S nexdesk -u 1001 -G nexdesk

# Copy package files and install production deps only
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# Copy built application from builder.
# models/ is deliberately not copied: it is not part of the repository, and a
# COPY of a path that does not exist fails the whole build. The directory is
# created below and is meant to be supplied as a volume.
COPY --from=builder --chown=nexdesk:nexdesk /app/server ./server
COPY --from=builder --chown=nexdesk:nexdesk /app/public ./public
COPY --from=builder --chown=nexdesk:nexdesk /app/plugins ./plugins
COPY --from=builder --chown=nexdesk:nexdesk /app/scripts ./scripts

# Create data directory with proper permissions
RUN mkdir -p /app/data /app/models/embedding && \
    chown -R nexdesk:nexdesk /app/data /app/models

# Switch to non-root user
USER nexdesk

# Expose port
EXPOSE 3456

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3456/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start the application
CMD ["node", "server/index.js"]