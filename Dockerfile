# ==========================================
# Fast Mobile - Clash Royale P2P Matchmaking
# Production Dockerfile for Google Cloud Run
# ==========================================

# Step 1: Build the frontend static assets and server bundle
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package descriptors
COPY package*.json ./

# Install all dependencies
RUN npm ci

# Copy the entire source code
COPY . .

# Build the frontend (Vite) and compile the backend server (esbuild)
# This outputs the compiled backend to dist/server.cjs and static assets to dist/
RUN npm run build

# Step 2: Production execution environment
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy package files
COPY package*.json ./

# Install only production dependencies to optimize container size and cold-starts
RUN npm ci --omit=dev

# Copy compiled distribution files from the builder stage
COPY --from=builder /app/dist ./dist

# Expose port 3000 for Google Cloud Run container ingress
EXPOSE 3000

# Start the Node.js production server
CMD ["node", "dist/server.cjs"]
