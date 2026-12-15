"use client";

import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  AREAS_NAV_MENU,
  CONTACT_US_MENU,
  RESOURCES_NAV_MENU,
  SITE_NAV,
} from "@/constants/site";
import { cn } from "@/lib/utils";
import { MobileMenuPortal } from "@/components/MobileMenuPortal";
import { ChevronDown } from "lucide-react";

interface SiteHeaderProps {
  overlayDesktop?: boolean;
  variant?: "default" | "lead";
  showDesktopCenterLogo?: boolean;

  /**
   * When true, only the logo is shown.
   * Used for pages such as giveaways.
   */
  logoOnly?: boolean;
}

export function SiteHeader({
  overlayDesktop = false,
  variant = "default",
  showDesktopCenterLogo = true,
  logoOnly = false,
}: SiteHeaderProps) {
  const pathname = usePathname() ?? "/";
  const isBlogPage = pathname.startsWith("/blog");

  const contactMenuId = useId();
  const areasMenuId = useId();
  const resourcesMenuId = useId();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isContactMenuOpen, setIsContactMenuOpen] = useState(false);
  const [isAreasMenuOpen, setIsAreasMenuOpen] = useState(false);
  const [isResourcesMenuOpen, setIsResourcesMenuOpen] = useState(false);
  const [previousPathname, setPreviousPathname] = useState(pathname);

  const desktopLeftPaths = new Set([
    "/listings",
    "/sell",
    "/commercial-properties",
  ]);
  const desktopLeftNav = SITE_NAV.filter((item) =>
    desktopLeftPaths.has(item.href),
  );
  const desktopRightNav = SITE_NAV.filter(
    (item) => !desktopLeftPaths.has(item.href),
  );

  const isHeroHeader = overlayDesktop;
  const isLeadHeader = !overlayDesktop && variant === "lead";

  const desktopLogoSrc = "/desktop-hero-logo.webp";
  const mobileLogoSrc = "/mobile-header-logo.webp";

  // Display the centered desktop logo in white on every header background.
  const useWhiteDesktopLogo = true;

  const showLeadCenteredDesktopNav = isLeadHeader && !showDesktopCenterLogo;

  const isActiveNavItem = (href: string) => {
    if (href.includes("#")) {
      return false;
    }

    if (href === "/") {
      return pathname === "/";
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // Close all navigation menus when the pathname changes.
  if (previousPathname !== pathname) {
    setPreviousPathname(pathname);
    setIsMobileMenuOpen(false);
    setIsContactMenuOpen(false);
    setIsAreasMenuOpen(false);
    setIsResourcesMenuOpen(false);
  }

  useEffect(() => {
    if (!isContactMenuOpen && !isAreasMenuOpen && !isResourcesMenuOpen) {
      return;
    }

    const handleClickOutside = () => {
      setIsContactMenuOpen(false);
      setIsAreasMenuOpen(false);
      setIsResourcesMenuOpen(false);
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsContactMenuOpen(false);
        setIsAreasMenuOpen(false);
        setIsResourcesMenuOpen(false);
      }
    };

    window.addEventListener("click", handleClickOutside);
    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("click", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isContactMenuOpen, isAreasMenuOpen, isResourcesMenuOpen]);

  const renderAreasDropdown = () => {
    return (
      <div
        id={areasMenuId}
        role="menu"
        aria-label="Areas menu"
        aria-hidden={!isAreasMenuOpen}
        className={cn(
          "absolute right-0 top-[calc(100%+0.75rem)] z-[120] w-56 overflow-hidden rounded-2xl border border-white/18 bg-[var(--sandstone-navy)] shadow-[0_30px_70px_-40px_rgba(0,0,0,0.75)] transition",
          isAreasMenuOpen
            ? "visible pointer-events-auto opacity-100"
            : "invisible pointer-events-none opacity-0",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <ul className="py-2">
          {AREAS_NAV_MENU.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                role="menuitem"
                className="block px-4 py-3 text-sm font-light text-white/90 transition hover:bg-white/10 hover:text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const renderResourcesDropdown = () => {
    return (
      <div
        id={resourcesMenuId}
        role="menu"
        aria-label="Resources menu"
        aria-hidden={!isResourcesMenuOpen}
        className={cn(
          "absolute right-0 top-[calc(100%+0.75rem)] z-[120] w-56 overflow-hidden rounded-2xl border border-white/18 bg-[var(--sandstone-navy)] shadow-[0_30px_70px_-40px_rgba(0,0,0,0.75)] transition",
          isResourcesMenuOpen
            ? "visible pointer-events-auto opacity-100"
            : "invisible pointer-events-none opacity-0",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <ul className="py-2">
          {RESOURCES_NAV_MENU.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={() => setIsResourcesMenuOpen(false)}
                role="menuitem"
                className="block px-4 py-3 text-sm font-light text-white/90 transition hover:bg-white/10 hover:text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const renderContactDropdown = () => {
    if (!isContactMenuOpen) {
      return null;
    }

    return (
      <div
        id={contactMenuId}
        role="menu"
        aria-label="Contact menu"
        className="absolute right-0 top-[calc(100%+0.75rem)] z-[120] w-60 overflow-hidden rounded-2xl border border-white/18 bg-[var(--sandstone-navy)] shadow-[0_30px_70px_-40px_rgba(0,0,0,0.75)]"
        onClick={(event) => event.stopPropagation()}
      >
        <ul className="py-2">
          {CONTACT_US_MENU.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                role="menuitem"
                className="block px-4 py-3 text-sm font-light text-white/90 transition hover:bg-white/10 hover:text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  if (logoOnly) {
    return (
      <header className="sticky left-0 right-0 top-0 z-[80] border-b border-white/10 bg-[var(--sandstone-navy)] shadow-[0_10px_24px_-20px_rgba(17,24,61,0.85)]">
        <Link
          href="/"
          className="absolute left-4 top-1/2 z-[85] hidden -translate-y-1/2 items-center text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sandstone-navy)] lg:inline-flex"
          aria-label="Sandstone Real Estate Group - Home"
        >
          <div className="relative h-9 w-9 shrink-0">
            <Image
              src={mobileLogoSrc}
              alt="Sandstone Real Estate Group"
              fill
              className="object-contain brightness-110 contrast-110"
              sizes="36px"
              priority
            />
          </div>
        </Link>

        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 lg:h-[92px] lg:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sandstone-navy)] lg:hidden"
            aria-label="Sandstone Real Estate Group - Home"
          >
            <div className="relative h-9 w-9 shrink-0">
              <Image
                src={mobileLogoSrc}
                alt="Sandstone Real Estate Group"
                fill
                className="object-contain brightness-110 contrast-110"
                sizes="36px"
                priority
              />
            </div>
          </Link>

          <div className="lg:hidden" aria-hidden />
        </div>
      </header>
    );
  }

  return (
    <header
      className={cn(
        "left-0 right-0 z-[80]",
        overlayDesktop
          ? "absolute top-0 border-none bg-transparent lg:top-[40px]"
          : cn(
              "sticky top-0 border-b border-white/10 bg-[var(--sandstone-navy)]",
              isLeadHeader && "shadow-[0_10px_24px_-20px_rgba(17,24,61,0.85)]",
            ),
      )}
    >
      {showLeadCenteredDesktopNav ? (
        <Link
          href="/"
          className="absolute left-4 top-1/2 z-[85] hidden -translate-y-1/2 items-center text-[var(--sandstone-sand-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sandstone-navy)] lg:inline-flex"
          aria-label="Sandstone Real Estate Group - Home"
        >
          <div className="relative h-9 w-9 shrink-0">
            <Image
              src={mobileLogoSrc}
              alt="Sandstone Real Estate Group"
              fill
              className="object-contain brightness-110 contrast-110"
              sizes="36px"
              priority
            />
          </div>
        </Link>
      ) : null}

      <div
        className={cn(
          "mx-auto flex w-full max-w-[1440px] flex-col px-4 lg:flex-row lg:px-6",
          isHeroHeader
            ? "py-3 lg:h-[132px] lg:items-start lg:pt-3"
            : "py-3 lg:h-[92px] lg:py-1",
        )}
      >
        <div className="flex w-full items-center gap-3 lg:hidden">
          <Link
            href="/"
            className={cn(
              "flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sandstone-navy)]",
              isHeroHeader
                ? "text-[var(--sandstone-navy)] focus-visible:ring-[var(--sandstone-navy)]"
                : "text-[var(--sandstone-sand-gold)] focus-visible:ring-[var(--sandstone-sand-gold)]",
            )}
            aria-label="Sandstone Real Estate Group - Home"
          >
            <div className="relative h-10 w-10 shrink-0">
              <Image
                src={mobileLogoSrc}
                alt="Sandstone Real Estate Group"
                fill
                className="object-contain brightness-0 invert"
                sizes="40px"
                priority
              />
            </div>
          </Link>

          <div className="ml-auto">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((previous) => !previous)}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-nav"
              aria-label={
                isMobileMenuOpen
                  ? "Close navigation menu"
                  : "Open navigation menu"
              }
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold uppercase tracking-[0.09em] transition focus-visible:outline-none focus-visible:ring-2",
                isHeroHeader
                  ? "border-white/40 bg-[var(--sandstone-navy)]/70 text-white backdrop-blur-md hover:bg-[var(--sandstone-navy)]/90 focus-visible:ring-white"
                  : "border-white/30 bg-white/5 text-white hover:bg-white/10 focus-visible:ring-white",
              )}
            >
              <span aria-hidden className="inline-flex flex-col gap-1">
                <span className="block h-0.5 w-4 rounded-full bg-current" />
                <span className="block h-0.5 w-4 rounded-full bg-current" />
                <span className="block h-0.5 w-4 rounded-full bg-current" />
              </span>

              {isMobileMenuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        <div
          className={cn(
            "hidden w-full lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.35fr)]",
            isHeroHeader ? "items-start" : "items-center",
          )}
        >
          {showLeadCenteredDesktopNav ? (
            <>
              <nav aria-label="Primary left" className="flex-1">
                <ul className="flex items-center justify-end gap-1 xl:gap-3">
                  {desktopLeftNav.map((item) => {
                    if (item.href === "/areas") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsAreasMenuOpen((previous) => !previous);
                              setIsResourcesMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isAreasMenuOpen}
                            aria-controls={areasMenuId}
                            className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]"
                          >
                            <span>{item.label}</span>
                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isAreasMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderAreasDropdown()}
                        </li>
                      );
                    }

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            "inline-flex items-center whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]",
                            isActiveNavItem(item.href) &&
                              "underline decoration-gray-300 decoration-2 underline-offset-8",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <Link
                href="/"
                className={cn(
                  "mx-2 inline-flex items-center px-3 py-2 text-[13px] font-bold uppercase tracking-[0.1em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:mx-4",
                  isActiveNavItem("/") &&
                    "underline decoration-2 underline-offset-8",
                )}
                aria-label="Home"
              >
                Home
              </Link>

              <nav aria-label="Primary right" className="flex-1">
                <ul className="flex items-center justify-start gap-1 xl:gap-3">
                  {desktopRightNav.map((item) => {
                    if (item.href === "#resources") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsResourcesMenuOpen((previous) => !previous);
                              setIsAreasMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isResourcesMenuOpen}
                            aria-controls={resourcesMenuId}
                            className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]"
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isResourcesMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderResourcesDropdown()}
                        </li>
                      );
                    }

                    if (item.href === "/areas") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsAreasMenuOpen((previous) => !previous);
                              setIsResourcesMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isAreasMenuOpen}
                            aria-controls={areasMenuId}
                            className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]"
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isAreasMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderAreasDropdown()}
                        </li>
                      );
                    }

                    if (item.href === "/#contact") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsContactMenuOpen((previous) => !previous);
                              setIsAreasMenuOpen(false);
                              setIsResourcesMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isContactMenuOpen}
                            aria-controls={contactMenuId}
                            className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]"
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isContactMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderContactDropdown()}
                        </li>
                      );
                    }

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            "inline-flex items-center whitespace-nowrap px-2 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:text-[var(--sandstone-off-white)] xl:px-3 xl:text-[13px] xl:tracking-[0.1em]",
                            isActiveNavItem(item.href) &&
                              "underline decoration-gray-300 decoration-2 underline-offset-8",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                  <li>
                    <Link
                      href="/login"
                      className="inline-flex items-center whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/60 px-3 py-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--sandstone-sand-gold)] transition hover:bg-[var(--sandstone-sand-gold)] hover:text-[var(--sandstone-navy)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]"
                    >
                      Login
                    </Link>
                  </li>
                </ul>
              </nav>
            </>
          ) : (
            <>
              <nav
                aria-label="Primary left"
                className="justify-self-end pr-3 xl:pr-5"
              >
                <ul
                  className={cn(
                    "flex items-center gap-3 xl:gap-4",
                    isLeadHeader && "gap-2",
                    isHeroHeader ? "h-12" : "min-h-9",
                  )}
                >
                  {desktopLeftNav.map((item) => {
                    if (item.href === "/areas") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsAreasMenuOpen((previous) => !previous);
                              setIsResourcesMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isAreasMenuOpen}
                            aria-controls={areasMenuId}
                            className={cn(
                              isLeadHeader
                                ? "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-light uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] transition hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                                : "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                            )}
                          >
                            <span>{item.label}</span>
                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isAreasMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderAreasDropdown()}
                        </li>
                      );
                    }

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            isLeadHeader
                              ? "inline-flex items-center whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-light uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition duration-200 hover:-translate-y-px hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                              : "whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                            isLeadHeader &&
                              isActiveNavItem(item.href) &&
                              "border-[var(--sandstone-sand-gold)] bg-[var(--sandstone-sand-gold)] text-[var(--sandstone-navy)] hover:text-[var(--sandstone-navy)]",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              {showDesktopCenterLogo ? (
                <Link
                  href="/"
                  className={cn(
                    "justify-self-center flex items-center gap-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                    isLeadHeader && "relative justify-center px-2",
                  )}
                  aria-label="Sandstone Real Estate Group - Home"
                >
                  {isLeadHeader ? (
                    <span
                      aria-hidden
                      className="absolute inset-x-4 top-1/2 h-9 -translate-y-1/2 rounded-full bg-[var(--sandstone-sand-gold)]/10 blur-2xl"
                    />
                  ) : null}

                  <div
                    className={cn(
                      "relative shrink-0",
                      isHeroHeader
                        ? "h-[108px] w-[150px] xl:h-[118px] xl:w-[170px]"
                        : isLeadHeader
                          ? "h-[110px] w-[165px]"
                          : "h-[86px] w-[130px]",
                    )}
                  >
                    <Image
                      src={
                        isBlogPage ? "/mobile-header-logo.webp" : desktopLogoSrc
                      }
                      alt="Sandstone Real Estate Group"
                      fill
                      className={cn(
                        "object-contain",
                        useWhiteDesktopLogo && "brightness-0 invert",
                        isHeroHeader
                          ? ""
                          : isLeadHeader
                            ? "drop-shadow-[0_4px_10px_rgba(183,150,120,0.15)]"
                            : "",
                      )}
                      sizes={
                        isHeroHeader
                          ? "170px"
                          : isLeadHeader
                            ? "165px"
                            : "130px"
                      }
                      priority
                    />
                  </div>
                </Link>
              ) : (
                <div
                  aria-hidden
                  className={cn(
                    "shrink-0",
                    isHeroHeader
                      ? "h-[108px] w-[150px] xl:h-[118px] xl:w-[170px]"
                      : isLeadHeader
                        ? "h-[110px] w-[165px]"
                        : "h-[86px] w-[130px]",
                  )}
                />
              )}

              <nav
                aria-label="Primary right"
                className="min-w-0 justify-self-start pl-3 xl:pl-5"
              >
                <ul
                  className={cn(
                    "flex items-center gap-3 xl:gap-4",
                    isLeadHeader && "gap-2",
                    isHeroHeader ? "h-12" : "min-h-9",
                  )}
                >
                  {desktopRightNav.map((item) => {
                    if (item.href === "#resources") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsResourcesMenuOpen((previous) => !previous);
                              setIsAreasMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isResourcesMenuOpen}
                            aria-controls={resourcesMenuId}
                            className={cn(
                              isLeadHeader
                                ? "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-light uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] transition hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                                : "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                            )}
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isResourcesMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderResourcesDropdown()}
                        </li>
                      );
                    }

                    if (item.href === "/areas") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsAreasMenuOpen((previous) => !previous);
                              setIsResourcesMenuOpen(false);
                              setIsContactMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isAreasMenuOpen}
                            aria-controls={areasMenuId}
                            className={cn(
                              isLeadHeader
                                ? "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-light uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] transition hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                                : "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                            )}
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isAreasMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderAreasDropdown()}
                        </li>
                      );
                    }

                    if (item.href === "/#contact") {
                      return (
                        <li key={item.href} className="relative">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setIsContactMenuOpen((previous) => !previous);
                              setIsAreasMenuOpen(false);
                              setIsResourcesMenuOpen(false);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={isContactMenuOpen}
                            aria-controls={contactMenuId}
                            className={cn(
                              isLeadHeader
                                ? "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-light uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] transition hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                                : "inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                            )}
                          >
                            <span>{item.label}</span>

                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "h-4 w-4 transition-transform",
                                isContactMenuOpen && "rotate-180",
                              )}
                            />
                          </button>

                          {renderContactDropdown()}
                        </li>
                      );
                    }

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            isLeadHeader
                              ? "inline-flex items-center whitespace-nowrap rounded-full border border-[var(--sandstone-sand-gold)]/45 bg-[var(--sandstone-sand-gold)]/8 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--sandstone-sand-gold)] transition hover:border-[var(--sandstone-sand-gold)]/70 hover:bg-[var(--sandstone-sand-gold)]/18 hover:text-white xl:px-4 xl:text-[12px]"
                              : "whitespace-nowrap text-[13px] font-medium tracking-[0.01em] text-white transition-colors duration-200 hover:text-[var(--sandstone-sand-gold)] xl:text-[14px]",
                            isLeadHeader &&
                              isActiveNavItem(item.href) &&
                              "border-[var(--sandstone-sand-gold)] bg-[var(--sandstone-sand-gold)] text-[var(--sandstone-navy)] hover:text-[var(--sandstone-navy)]",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                  <li>
                    <Link
                      href="/login"
                      className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-full border border-white/60 px-4 text-[13px] font-medium text-white transition hover:border-[var(--sandstone-sand-gold)] hover:bg-[var(--sandstone-sand-gold)] hover:text-[var(--sandstone-navy)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] xl:text-[14px]"
                    >
                      Login
                    </Link>
                  </li>
                </ul>
              </nav>
            </>
          )}
        </div>
      </div>

      <MobileMenuPortal
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        navItems={[
          ...SITE_NAV.filter(
            (item) =>
              item.href !== "/#contact" &&
              item.href !== "/areas" &&
              item.href !== "#resources",
          ),
          { label: "Login", href: "/login" },
        ]}
        resourceItems={RESOURCES_NAV_MENU}
        areaItems={AREAS_NAV_MENU}
        contactItems={CONTACT_US_MENU}
      />
    </header>
  );
}
