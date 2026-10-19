"use client";

import {
  Activity,
  BarChart3,
  Building2,
  CircleDollarSign,
  HandCoins,
  Landmark,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { BrandIcon } from "./brand-icon";

export function BrandPanel() {
  const tCommon = useTranslations("common");

  return (
    <section className="relative hidden min-h-screen overflow-hidden bg-[#edf4fd] px-10 py-8 transition-colors lg:flex lg:flex-col dark:bg-[#172941] xl:px-[5.2vw]">
      <div className="absolute inset-0 bg-[linear-gradient(112deg,rgba(255,255,255,0.88)_0%,rgba(240,247,255,0.72)_49%,rgba(207,226,249,0.22)_100%)] dark:bg-[radial-gradient(ellipse_at_72%_34%,rgba(77,137,220,0.19),transparent_34%),linear-gradient(118deg,#17283f_0%,#1d3450_52%,#172941_100%)]" />
      <header className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div>
            <p className="text-base font-bold tracking-tight text-[#14223e] dark:text-slate-100">
              {tCommon("app.brand")}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Trusted People, Brighter Futures
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500">
          <span>An toàn</span>
          <span>|</span>
          <span>Minh bạch</span>
          <span>|</span>
          <span>Hiệu quả</span>
        </div>
      </header>

      <div className="relative z-10 mt-[clamp(38px,7vh,76px)] max-w-[560px]">
        <h1 className="text-[clamp(37px,3.7vw,56px)] font-bold leading-[1.08] tracking-tight text-[#101e39] dark:text-slate-100">
          Kết nối giá trị
          <br />
          <span className="text-[#1456db] dark:text-blue-400">
            Tạo dựng tương lai
          </span>
        </h1>
        <p className="mt-4 max-w-[470px] text-[16px] leading-[1.65] text-slate-600 dark:text-slate-300">
          Nền tảng P2P Lending giúp kết nối nhà đầu tư và người vay, mở ra cơ
          hội tài chính minh bạch, an toàn và bền vững cho mọi người.
        </p>
        <div className="mt-6 flex items-center gap-6">
          <Feature
            icon={<Activity />}
            label={
              <>
                Tăng trưởng
                <br />
                bền vững
              </>
            }
          />
          <Feature
            icon={<ShieldCheck />}
            label={
              <>
                Bảo mật
                <br />
                tuyệt đối
              </>
            }
          />
          <Feature
            icon={<Users />}
            label={
              <>
                Kết nối
                <br />
                cộng đồng
              </>
            }
          />
        </div>
      </div>

      <div className="pointer-events-none absolute right-[4%] top-[20%] z-10 w-[23%] rounded-2xl border border-white/80 bg-white/75 p-3 shadow-[0_12px_38px_rgba(30,64,175,0.12)] backdrop-blur-md dark:border-[#38516f] dark:bg-[#243b59]/95 dark:shadow-[0_12px_38px_rgba(5,15,32,0.24)] xl:right-[5%] xl:top-[18%]">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">
            <BarChart3 className="h-5 w-5" />
          </span>
          <div className="text-[9px] leading-4 text-slate-500 dark:text-slate-400">
            Khoản vay được giải ngân
            <p className="text-sm font-bold text-blue-800 dark:text-blue-300">
              1.250 tỷ VNĐ
            </p>
            <span className="text-[9px] text-emerald-600 dark:text-emerald-300">
              ↑ 12,5% so với tháng trước
            </span>
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute right-[6%] top-[36%] z-10 w-[24%] rounded-2xl border border-white/80 bg-white/75 p-3 shadow-[0_12px_38px_rgba(30,64,175,0.12)] backdrop-blur-md dark:border-[#38516f] dark:bg-[#243b59]/95 dark:shadow-[0_12px_38px_rgba(5,15,32,0.24)] xl:right-[7%]">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">
            <Users className="h-5 w-5" />
          </span>
          <div className="text-[9px] leading-4 text-slate-500 dark:text-slate-400">
            Nhà đầu tư đang hoạt động
            <p className="text-sm font-bold text-blue-800 dark:text-blue-300">
              8.960
            </p>
            <span className="text-[9px] text-emerald-600 dark:text-emerald-300">
              ↑ 15,2% so với tháng trước
            </span>
          </div>
        </div>
      </div>

      <div className="absolute bottom-[-7%] left-[6%] right-[4%] z-10 rotate-[2deg] overflow-hidden rounded-t-[22px] border border-slate-200 bg-white shadow-[0_22px_65px_rgba(20,42,82,0.24)] dark:border-[#344b68] dark:bg-[#20344e] dark:shadow-[0_22px_65px_rgba(5,15,32,0.32)]">
        <div className="grid min-h-[390px] grid-cols-[150px_1fr]">
          <aside className="bg-[#17243e] p-4 text-white">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4 text-[11px] font-semibold">
              <BrandMark small />
              P2P Lending
            </div>
            <div className="mt-4 space-y-2 text-[9px] text-slate-400">
              {[
                "Tổng quan",
                "Quản lý người vay",
                "Quản lý nhà đầu tư",
                "Danh mục khoản vay",
                "Thanh toán",
                "Báo cáo",
                "Người dùng",
                "Cài đặt",
              ].map((item, i) => (
                <div
                  className={`flex items-center gap-2 rounded-md px-2 py-2 ${i === 0 ? "bg-blue-600 text-white" : ""}`}
                  key={item}
                >
                  <span className="h-3 w-3 rounded-sm bg-current opacity-70" />
                  {item}
                </div>
              ))}
            </div>
          </aside>
          <div className="bg-[#fbfdff] p-4 dark:bg-[#172941] xl:p-5">
            <div className="flex items-center justify-between text-sm font-bold text-slate-800 dark:text-slate-100">
              Tổng quan hệ thống
              <span className="rounded-md border border-slate-200 px-2 py-1 text-[9px] font-normal text-slate-500 dark:border-slate-700 dark:text-slate-400">
                7 ngày qua⌄
              </span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              <DashboardStat
                icon={<Landmark />}
                label="Tổng giá trị giải ngân"
                value="1.250 tỷ VNĐ"
                trend="↑ 12,5%"
              />
              <DashboardStat
                icon={<Users />}
                label="Tổng số người vay"
                value="12.480"
                trend="↑ 8,3%"
              />
              <DashboardStat
                icon={<Users />}
                label="Tổng số nhà đầu tư"
                value="8.960"
                trend="↑ 15,2%"
              />
              <DashboardStat
                icon={<Activity />}
                label="Tỷ lệ nợ quá hạn"
                value="1,8%"
                trend="↓ 0,6%"
              />
            </div>
            <div className="mt-3 grid grid-cols-[1.2fr_0.8fr] gap-3">
              <div className="rounded-xl border border-slate-100 p-3 dark:border-[#2d4562] dark:bg-[#1c3049]/70">
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  Biểu đồ giải ngân
                </p>
                <svg
                  aria-label="Biểu đồ giải ngân minh họa"
                  className="mt-2 h-[140px] w-full"
                  role="img"
                  viewBox="0 0 500 150"
                >
                  <path
                    d="M18 130H490M18 95H490M18 60H490M18 25H490"
                    className="dark:stroke-[#344b68]"
                    stroke="#edf1f6"
                  />
                  {[46, 66, 82, 73, 92, 103, 123].map((h, i) => (
                    <rect
                      key={i}
                      x={32 + i * 62}
                      y={130 - h}
                      width="34"
                      height={h}
                      rx="4"
                      fill={i > 4 ? "#3478ef" : "#72b8ee"}
                    />
                  ))}
                  {["Th1", "Th2", "Th3", "Th4", "Th5", "Th6", "Th7"].map(
                    (m, i) => (
                      <text
                        key={m}
                        x={30 + i * 62}
                        y="145"
                        fill="#8794a9"
                        fontSize="9"
                      >
                        {m}
                      </text>
                    ),
                  )}
                </svg>
              </div>
              <div className="rounded-xl border border-slate-100 p-3 dark:border-[#2d4562] dark:bg-[#1c3049]/70">
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  Cơ cấu danh mục cho vay
                </p>
                <div className="flex items-center gap-3 pt-4">
                  <div className="flex h-[112px] w-[112px] shrink-0 items-center justify-center rounded-full bg-[conic-gradient(#2563eb_0_42%,#0395e9_42%_70%,#60a5fa_70%_88%,#bfdbfe_88%_100%)] p-5">
                    <div className="flex h-full w-full items-center justify-center rounded-full bg-white text-center text-[11px] font-bold text-slate-700 dark:bg-[#14243a] dark:text-slate-100">
                      1.250
                      <br />
                      tỷ VNĐ
                    </div>
                  </div>
                  <div className="space-y-2 text-[9px] text-slate-500 dark:text-slate-400">
                    <p>■ Vay tiêu dùng　42%</p>
                    <p>■ Vay kinh doanh　28%</p>
                    <p>■ Vay giáo dục　18%</p>
                    <p>■ Khác　12%</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <BrandIcon
      size={small ? 28 : 48}
      className={small ? "h-7 w-7" : "h-12 w-12"}
    />
  );
}

function Feature({
  icon,
  label,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100/80 text-blue-600 dark:bg-blue-300/15 dark:text-blue-300">
        {icon}
      </span>
      <span className="text-[12px] font-semibold leading-4 text-slate-800 dark:text-slate-200">
        {label}
      </span>
    </div>
  );
}

function DashboardStat({
  icon,
  label,
  value,
  trend,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  trend: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-2.5 dark:border-[#2d4562] dark:bg-[#203650]">
      <div className="flex items-center gap-1.5 text-[8px] text-slate-500 dark:text-slate-400">
        <span className="text-blue-600 dark:text-blue-300">{icon}</span>
        {label}
      </div>
      <p className="mt-1 text-[11px] font-bold text-slate-800 dark:text-slate-200">
        {value}
      </p>
      <p className="mt-1 text-[9px] text-emerald-600 dark:text-emerald-300">{trend}</p>
    </div>
  );
}
