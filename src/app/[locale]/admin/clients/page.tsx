import React from 'react';

import {USER_ROLE} from '@/constants/roles';

import type {Locale} from '@/lib/i18n/config';
import {getDictionary} from '@/lib/i18n/getDictionary';
import {requireRole} from '@/lib/supabase/session';

import {getAdminClientsList} from '@/services/adminService';

import {ClientsTable} from '@/components/admin/clients/ClientsTable';

export default async function AdminClientsPage(props: {params: Promise<{locale: Locale}>}) {
  const {locale} = await props.params;
  await requireRole([USER_ROLE.ADMIN]);

  const dict = await getDictionary(locale);
  const clients = await getAdminClientsList();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h1 text-foreground tracking-tight">{dict.admin.clientsPage.title}</h1>
        <p className="text-muted-foreground">{dict.admin.clientsPage.subtitle}</p>
      </div>

      <div className="border-border bg-card rounded-xl border p-4 shadow-sm">
        <ClientsTable data={clients} />
      </div>
    </div>
  );
}
