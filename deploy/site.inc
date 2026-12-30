root /usr/share/nginx/html;
index index.html;
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types text/plain text/css application/javascript application/json image/svg+xml;

location ^~ /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
    try_files $uri =404;
}

# 文件名没有内容哈希，保留条件请求，避免版本更新后继续读到上个版本的图或音频。
location ~* \.(svg|png|webp|jpg|jpeg|gif|ico|mp3)$ {
    add_header Cache-Control "public, no-cache";
    try_files $uri =404;
}

location = /index.html {
    # 离线镜像里不同版本的入口可能同长度、同修改时间，不能据此返回 304。
    etag off;
    if_modified_since off;
    add_header Cache-Control "no-store" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header Content-Security-Policy "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" always;
}

location ^~ /api/ {
    proxy_pass http://game_api/api/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_hide_header Cache-Control;
    add_header Cache-Control no-store always;
    client_max_body_size 1m;
    proxy_read_timeout 60s;
    proxy_send_timeout 60s;
}

location / {
    try_files $uri $uri/ /index.html;
}
