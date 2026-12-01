import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ScanSearch,
  Cpu,
  Map as MapIcon,
  Building2,
  ShieldAlert,
  Truck,
  FileText,
  Menu,
  X,
  Upload,
} from 'lucide-react';
import { DisasterProvider, useDisaster } from './context/DisasterContext';
import { PageId } from './types/disaster';
import { OverviewPage } from './pages/OverviewPage';
import { ImageAnalysisPage } from './pages/ImageAnalysisPage';
import { AgentCentrePage } from './pages/AgentCentrePage';
import { GeoIntelligencePage } from './pages/GeoIntelligencePage';
import { DamageAssessmentPage } from './pages/DamageAssessmentPage';
import { RiskPrioritisationPage } from './pages/RiskPrioritisationPage';
import { EmergencyResourcesPage } from './pages/EmergencyResourcesPage';
import { IncidentReportsPage } from './pages/IncidentReportsPage';

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
  { id: 'analysis', label: 'Disaster Image Analysis', icon: ScanSearch },
  { id: 'agents', label: 'AI Agent Centre', icon: Cpu },
  { id: 'geo', label: 'Geographic Intelligence', icon: MapIcon },
  { id: 'damage', label: 'Damage Assessment', icon: Building2 },
  { id: 'risk', label: 'Risk Prioritisation', icon: ShieldAlert },
  { id: 'resources', label: 'Emergency Resources', icon: Truck },
  { id: 'reports', label: 'Incident Reports', icon: FileText },
];

function CommandWorkspace() {
  const {
    activePage,
    setActivePage,
    activeIncident,
    pipeline,
    isLoadingState,
    statusAnnouncement,
  } = useDisaster();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'analysis':
        return <ImageAnalysisPage />;
      case 'agents':
        return <AgentCentrePage />;
      case 'geo':
        return <GeoIntelligencePage />;
      case 'damage':
        return <DamageAssessmentPage />;
      case 'risk':
        return <RiskPrioritisationPage />;
      case 'resources':
        return <EmergencyResourcesPage />;
      case 'reports':
        return <IncidentReportsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#080E1A] text-slate-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-cyan-400 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {statusAnnouncement}
      </div>

      {quotaExceeded && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar (256px) */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/90 bg-[#0B1221] shrink-0">
          <div className="px-6 py-5 border-b border-slate-800/90">
            <button
              type="button"
              onClick={() => setActivePage('overview')}
              className="text-left rounded"
              aria-label="DISASTER-X AI Overview Dashboard"
            >
              <span className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap">
                DISASTER-X AI
              </span>
              <p className="mt-0.5 text-xs text-slate-400 whitespace-nowrap">
                PROMPTWARS × TECHSPARK
              </p>
            </button>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Command Centre Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActivePage(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-200'
                      : 'text-slate-300 hover:bg-slate-800/50 hover:text-slate-100'
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="px-5 py-4 border-t border-slate-800/90 text-xs text-slate-400 space-y-1">
            <p className="font-medium text-slate-300 truncate">{activeIncident.title}</p>
            <p className="font-mono tabular-nums text-[11px] text-slate-400">
              {activeIncident.location.lat.toFixed(4)}, {activeIncident.location.lng.toFixed(4)}
            </p>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation Menu">
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-50 w-64 bg-[#0B1221] border-r border-slate-800 flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <span className="font-display text-base font-bold text-slate-50">
                  DISASTER-X AI
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-100"
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Mobile Navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        setActivePage(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-cyan-500/15 text-cyan-200'
                          : 'text-slate-300 hover:bg-slate-800/50 hover:text-slate-100'
                      }`}
                    >
                      <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Workspace Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-slate-800/90 bg-[#0B1221]/80">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-lg border border-slate-800 p-2 text-slate-300 hover:text-white"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                  Command Centre
                </span>
                <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
                <h1 className="font-display font-semibold text-slate-100 truncate">
                  {currentNav.label}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {pipeline.isRunning && (
                <button
                  type="button"
                  onClick={() => setActivePage('agents')}
                  className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
                >
                  Running Agent Stage {pipeline.activeStage}/5
                </button>
              )}

              <button
                type="button"
                onClick={() => setActivePage('analysis')}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Analyze Image</span>
              </button>
            </div>
          </header>

          {/* Viewport Canvas */}
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 p-6 max-w-[1440px] w-full mx-auto focus:outline-none"
          >
            {isLoadingState ? (
              <div className="space-y-4" role="status" aria-label="Loading disaster command workspace">
                <div className="h-48 rounded-xl border border-slate-800 bg-[#111827] animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-28 rounded-xl border border-slate-800 bg-[#111827] animate-pulse"
                    />
                  ))}
                </div>
              </div>
            ) : (
              renderPage()
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <DisasterProvider>
      <CommandWorkspace />
    </DisasterProvider>
  );
}
