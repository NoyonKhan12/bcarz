# Multi-stage build for Flutter Customer App
FROM ghcr.io/cirruslabs/flutter:latest as builder

WORKDIR /app

# Copy pubspec files
COPY pubspec.yaml pubspec.lock ./

# Get dependencies
RUN flutter pub get

# Copy source code
COPY . .

# Build APK (for Android)
RUN flutter build apk --release

# Web build (for testing)
RUN flutter build web --release

# Final stage - serve with nginx
FROM nginx:alpine

EXPOSE 80

# Copy built web files to nginx
COPY --from=builder /app/build/web /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/nginx.conf

CMD ["nginx", "-g", "daemon off;"]
