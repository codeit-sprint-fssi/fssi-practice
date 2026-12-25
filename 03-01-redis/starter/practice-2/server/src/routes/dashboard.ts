// 반 대시보드 API
import { Router } from "express";
import { cacheGet, cacheSet, keys } from "../cache.js";
import { getDashboardFromDb, type Dashboard } from "../dashboard-query.js";

// [TODO 2] 반 대시보드 캐시를 몇 초 동안 둘지 정하고, 그렇게 정한 이유를 주석으로 남겨요.
//   undefined면 TTL 없이 저장돼요(만료되지 않아요).
// 이유:
export const DASHBOARD_TTL_SECONDS: number | undefined = undefined;

export const dashboardRouter = Router();

dashboardRouter.get("/api/classes/:slug/dashboard", async (req, res) => {
  const started = performance.now();
  const { slug } = req.params;
  const key = keys.dashboard(slug);

  // [TODO 1] Cache-Aside: 캐시를 먼저 보고, 없을 때만 데이터베이스에서 계산해서 캐시에 넣어요.
  //   1) cacheGet<Dashboard>(key)로 캐시를 찾아요. 있으면 X-Cache: HIT 헤더와 함께 바로 돌려줘요.
  //   2) 없으면 아래처럼 데이터베이스에서 계산해요.
  //   3) 계산한 결과를 cacheSet(key, dashboard, DASHBOARD_TTL_SECONDS)로 넣고, X-Cache: MISS로 돌려줘요.
  //   지금은 매번 데이터베이스에서 계산해요.

  const dashboard = await getDashboardFromDb(slug);
  if (!dashboard) {
    res.status(404).json({ error: `반을 찾을 수 없어요: ${slug}` });
    return;
  }

  res.set("X-Response-Time", `${Math.round(performance.now() - started)}ms`);
  res.json(dashboard);
});
