'use client';

import Image from 'next/image';
import Link from 'next/link';
import {useEffect, useState} from 'react';

import {ArrowRight, HeartPulse, Play} from 'lucide-react';

import {ROUTES, buildRoute, withRequestedAddress} from '@/config/navigation';
import {siteConfig} from '@/config/site';

import {analytics} from '@/lib/analytics';
import type {Locale} from '@/lib/i18n/config';
import {createClient} from '@/lib/supabase/client';

import {useDictionary} from '@/providers/dictionaryProvider';

import {DemoVideoModal} from '@/components/marketing/hero_section/components/DemoVideoModal';
import {Button} from '@/components/ui/button';

export function HeroSection({locale}: {locale: Locale}) {
  const dict = useDictionary();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({data: {session}}) => {
      setIsAuthenticated(!!session);
      setIsLoading(false);
    });
  }, []);

  const ctaHref = isLoading
    ? `#`
    : isAuthenticated
      ? buildRoute(locale, ROUTES.DASHBOARD.SCHEDULE)
      : withRequestedAddress(buildRoute(locale, ROUTES.AUTH.LOGIN), buildRoute(locale, ROUTES.DASHBOARD.SCHEDULE));

  return (
    <section className="relative mx-auto flex min-h-svh w-full max-w-7xl flex-col items-center justify-center gap-12 overflow-hidden px-6 pt-20 pb-12 md:px-10 md:pt-28 md:pb-16 lg:flex-row lg:gap-16">
      {/* Background abstract element */}
      <div className="from-primary/10 via-brand-stretch/5 absolute top-0 right-0 -z-10 h-[800px] w-full rounded-bl-[100px] bg-gradient-to-br to-transparent opacity-70 md:w-[60%] md:rounded-bl-[200px]" />

      {/* TEXT: 50% width */}
      <div className="z-10 w-full shrink-0 space-y-8 lg:w-[50%]">
        <div className="bg-secondary border-border text-primary mb-4 inline-block rounded-full border px-4 py-1.5 text-sm font-semibold">
          {dict.hero.badge}
        </div>

        <h1 className="text-foreground text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl md:text-6xl lg:text-[4rem]">
          {dict.hero.title} <br className="hidden lg:block" />
          <span className="from-primary to-brand-strength bg-gradient-to-r bg-clip-text text-transparent">
            {dict.hero.subtitle}
          </span>
        </h1>

        <p className="text-muted-foreground text-lg leading-relaxed md:text-xl">{dict.hero.desc}</p>

        <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:flex-wrap lg:flex-nowrap">
          <Button
            render={<Link href={ctaHref} />}
            nativeButton={false}
            size="lg"
            className="group hover:bg-brand-balance cursor-pointer rounded-full bg-[#111111] px-8 py-7 text-lg font-bold text-white shadow-lg transition-all duration-300 hover:shadow-xl"
            onClick={() => analytics.trackStartTraining('hero_section')}
            disabled={isLoading}>
            {dict.hero.cta1}
            <ArrowRight className="ml-2 size-5 transition-transform group-hover:translate-x-1" />
          </Button>

          <DemoVideoModal>
            <Button
              variant="outline"
              size="lg"
              className="group border-border/60 hover:border-brand-balance hover:text-brand-balance bg-background cursor-pointer rounded-full border-2 px-8 py-7 text-lg font-bold shadow-sm transition-all duration-300">
              <div className="bg-brand-balance/10 group-hover:bg-brand-balance/20 mr-3 flex size-8 items-center justify-center rounded-full transition-colors">
                <Play className="text-brand-balance ml-0.5 size-4 fill-current" />
              </div>
              {dict.hero.cta2}
            </Button>
          </DemoVideoModal>
        </div>

        <div className="border-border flex items-center gap-8 border-t pt-8">
          <div>
            <p className="text-foreground text-3xl font-bold">{dict.hero.stats.clients}</p>
            <p className="text-muted-foreground text-sm font-medium tracking-wide uppercase">
              {dict.hero.stats.clientsLabel}
            </p>
          </div>
          <div className="bg-border h-12 w-px" />
          <div>
            <p className="text-foreground text-3xl font-bold">{dict.hero.stats.exp}</p>
            <p className="text-muted-foreground text-sm font-medium tracking-wide uppercase">
              {dict.hero.stats.expLabel}
            </p>
          </div>
        </div>
      </div>

      {/* IMAGE: Constrained vertical photo */}
      <div className="flex w-full items-center justify-center lg:flex-1 lg:justify-end">
        <div className="relative w-full max-w-[420px] xl:max-w-[480px]">
          <div className="group border-border/50 relative aspect-[4/5] overflow-hidden rounded-[2rem] border shadow-2xl">
            <Image
              src={siteConfig.images.hero}
              alt={dict.meta.heroImageAlt}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              priority
              className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
            />
            <div className="from-foreground/60 pointer-events-none absolute inset-0 bg-gradient-to-t via-transparent to-transparent" />
          </div>

          <div
            className="bg-card border-border absolute -bottom-6 -left-6 flex animate-bounce items-center gap-4 rounded-2xl border p-4 shadow-xl md:bottom-12 md:-left-4"
            style={{animationDuration: '3s'}}>
            <div className="bg-brand-balance/10 flex size-12 items-center justify-center rounded-full">
              <HeartPulse className="text-brand-balance size-6" />
            </div>
            <div>
              <p className="text-foreground text-sm font-bold">{dict.hero.floatingBadgeTitle}</p>
              <p className="text-muted-foreground text-xs">{dict.hero.floatingBadgeDesc}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
