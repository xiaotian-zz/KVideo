import { NextRequest, NextResponse } from 'next/server';

import {
  getAuthoritativeSession,
  getPublicAuthConfig,
  getServerSession,
  isAdminSession,
} from '@/lib/server/auth';

/**
 * 设置页唯一鉴权层：只允许管理员进入。
 * - 未配置托管账户时同样拦截，避免后台在无认证状态下暴露
 * - 普通用户或未登录用户直接重定向，无法通过 URL 绕过
 */
export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|json|woff|woff2|ttf|otf|mp4|webm)$).*)',
  ],
};

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isSettingsPath =
    pathname === '/settings' ||
    pathname.startsWith('/settings/') ||
    pathname === '/premium/settings' ||
    pathname.startsWith('/premium/settings/');

  if (isSettingsPath) {
    let hasAuth = true;

    try {
      const authConfig = await getPublicAuthConfig();
      hasAuth = authConfig.hasAuth;
    } catch {
      // 认证存储异常时按已配置认证处理，保持失败关闭
    }

    if (!hasAuth) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.startsWith('/premium') ? '/premium' : '/';
      url.search = '';
      return NextResponse.redirect(url);
    }

    let session = null;

    try {
      // 以存储中的账户状态为准：封禁或降权后旧会话同样失效
      session = await getAuthoritativeSession(request);
    } catch {
      try {
        session = await getServerSession(request);
      } catch {
        session = null;
      }
    }

    if (!session || !isAdminSession(session)) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.startsWith('/premium') ? '/premium' : '/';
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  const response = NextResponse.next();
  // 禁止 HTML 被 nginx/CDN 长期缓存，避免发版后旧页面引用已删除的旧静态资源
  response.headers.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate');
  return response;
}
