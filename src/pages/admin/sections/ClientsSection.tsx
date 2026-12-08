import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import { accountsApi } from '../../../api/client';
import { useHotels } from '../../../hooks/useQueries';
import type { ClientAccount, Hotel } from '../../../types';
import { Trash2 } from 'lucide-react';
import { DataSection } from '../shared/DataSection';
import { useSectionPermissions } from '../../../hooks/usePermissions';

const CLIENT_GENDER_LABELS: Record<string, string> = {
  femenino: 'Femenino',
  masculino: 'Masculino',
  otro: 'Otro',
  'prefiero-no-decir': 'Prefiere no decirlo',
};

// Valor del filtro para las cuentas anteriores al registro con país.
const NO_COUNTRY = 'sin-pais';

// Clients Section: cuentas de clientes (tabla clientes), separadas de los usuarios del sistema.
export default function ClientsSection() {
  // Crear y eliminar clientes según Roles y permisos.
  const permissions = useSectionPermissions();
  const { data: hotels } = useHotels();
  const hotel = (Array.isArray(hotels) ? hotels[0] : undefined) as Hotel | undefined;
  const selectedHotelId = hotel?.id || '';
  const [clients, setClients] = useState<ClientAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', username: '', email: '', phone: '', password: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClientAccount | null>(null);
  const [countryFilter, setCountryFilter] = useState('');

  const { countries: countryOptions, hasClientsWithoutCountry } = useMemo(() => {
    const names = new Set<string>();
    let withoutCountry = false;
    clients.forEach((client) => {
      if (client.country_name) names.add(client.country_name);
      else withoutCountry = true;
    });
    return {
      countries: Array.from(names).sort((a, b) => a.localeCompare(b, 'es')),
      hasClientsWithoutCountry: withoutCountry,
    };
  }, [clients]);

  const visibleClients = useMemo(() => {
    if (!countryFilter) return clients;
    if (countryFilter === NO_COUNTRY) return clients.filter((client) => !client.country_name);
    return clients.filter((client) => client.country_name === countryFilter);
  }, [clients, countryFilter]);

  const load = async () => {
    const { data, error: loadError } = await accountsApi.list<ClientAccount>('clients');
    setIsLoading(false);
    if (loadError) {
      setError(loadError);
      return;
    }
    setError(null);
    setClients(data || []);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async () => {
    if (!form.name.trim() || !form.username.trim() || !form.password) {
      setFormError('Nombre, usuario y contraseña son obligatorios');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const { data: created, error: createError, emailStatus } = await accountsApi.create<ClientAccount>('clients', {
        name: form.name.trim(),
        username: form.username.trim(),
        email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined,
        password: form.password,
        hotel_id: selectedHotelId || undefined,
      });
      if (!created) {
        setFormError(createError || 'No se pudo crear el cliente');
        return;
      }
      setClients((current) => [created, ...current]);
      setForm({ name: '', username: '', email: '', phone: '', password: '' });
      setShowForm(false);
      if (emailStatus?.sent) {
        toast.success(`Credenciales enviadas a ${emailStatus.to}`);
      } else if (emailStatus) {
        toast.error(`Cliente creado, pero no se envió el correo: ${emailStatus.error}`);
      } else {
        toast.success('Cliente creado');
      }
    } catch {
      setFormError('No se pudo crear el cliente');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const client = clientToDelete;
    if (!client) return;
    setDeletingId(client.id);
    const { error: deleteError } = await accountsApi.remove('clients', client.id);
    setDeletingId(null);
    if (deleteError) {
      toast.error(deleteError);
      return;
    }
    setClients((current) => current.filter((item) => item.id !== client.id));
    setClientToDelete(null);
    toast.success('Cliente eliminado');
  };

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={Boolean(clientToDelete)}
        title="Eliminar cliente"
        description={`¿Eliminar la cuenta de ${clientToDelete?.name || 'este cliente'}? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar cliente"
        busy={Boolean(deletingId)}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deletingId) setClientToDelete(null);
        }}
      />
      {showForm && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
          <h3 className="text-subtitle font-serif text-gray-900">Nuevo cliente</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Nombre completo"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
            <input
              type="text"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              placeholder="Nombre de usuario"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="Correo (opcional)"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
            <input
              type="tel"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
              placeholder="Teléfono (opcional)"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="Contraseña"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg text-label focus:outline-none focus:ring-2 focus:ring-gray-900/10"
            />
          </div>
          <p className="text-label text-gray-400">
            El cliente entra por el mismo login del sitio; no se le pide captcha al crearlo desde acá. Si
            cargás un correo, recibe ahí su usuario y contraseña.
          </p>
          {formError && <p className="text-label text-red-600">{formError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCreate}
              disabled={saving}
              className="px-4 py-2 bg-gray-900 text-white text-label font-medium rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              {saving ? 'Creando...' : 'Crear cliente'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); setFormError(null); }}
              className="px-4 py-2 bg-gray-100 text-gray-700 text-label font-medium rounded-lg hover:bg-gray-200 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="clients-country-filter" className="text-label text-gray-500">
          País
        </label>
        <select
          id="clients-country-filter"
          value={countryFilter}
          onChange={(event) => setCountryFilter(event.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-label text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-900 transition-all"
        >
          <option value="">Todos los países</option>
          {countryOptions.map((country) => (
            <option key={country} value={country}>
              {country}
            </option>
          ))}
          {hasClientsWithoutCountry && <option value={NO_COUNTRY}>Sin país</option>}
        </select>
        {countryFilter && (
          <span className="text-label text-gray-400">
            Mostrando {visibleClients.length} de {clients.length}
          </span>
        )}
      </div>

      <DataSection
        title="Clientes"
        isLoading={isLoading}
        error={error ? new Error(error) : null}
        data={visibleClients}
        columns={[
          { key: 'name', label: 'Nombre' },
          { key: 'username', label: 'Usuario' },
          { key: 'email', label: 'Correo', render: (item: any) => item.email || '—' },
          { key: 'phone', label: 'Teléfono', render: (item: any) => item.phone || '—' },
          {
            key: 'country',
            label: 'País',
            render: (item: any) =>
              item.country_name
                ? `${item.country_name}${item.country_dial ? ` (${item.country_dial})` : ''}`
                : '—',
          },
          {
            key: 'gender',
            label: 'Género',
            render: (item: any) => CLIENT_GENDER_LABELS[item.gender] || item.gender || '—',
          },
          {
            key: 'active',
            label: 'Estado',
            render: (item: any) => (
              <span className={`px-2 py-1 rounded-full text-label ${item.active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                {item.active ? 'Activo' : 'Inactivo'}
              </span>
            ),
          },
        ]}
        emptyMessage="No hay clientes registrados"
        addLabel="Nuevo cliente"
        onAdd={() => setShowForm(true)}
        rowActions={permissions.delete ? (item: ClientAccount) => (
          <button
            type="button"
            onClick={() => setClientToDelete(item)}
            disabled={deletingId === item.id}
            title="Eliminar cliente"
            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        ) : undefined}
      />
    </div>
  );
}
