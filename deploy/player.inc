# 本地预检和公网 HTTPS 入口使用相同的管理路由限制。
location ^~ /admin { return 404; }
location ^~ /api/admin { return 404; }
include /etc/nginx/site.inc;
