import { useState, useEffect } from 'react'
import { getUsers, getRoles, updateUser, deleteUserAccount, isUsernameAvailable } from '../services/users'
import { createManagedUser } from '../services/auth'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { isAttachmentsSchemaMissing } from '../services/attachments'
import { normalizeUsername, validateUsername } from '../lib/usernames'
import { PERMISSIONS } from '../lib/permissions'
import type { UserRole, UserStatus } from '../types/database'
import {
  Users,
  Shield,
  Building2,
  Settings,
  Plus,
  Search,
  Filter,
  Edit,
  ChevronDown,
  UserPlus,
  Loader2,
  X,
  Save,
  UserX,
  UserCheck,
  Trash2,
  AlertTriangle,
} from 'lucide-react'

const ROLE_STYLES: Record<string, string> = {
  Admin: 'bg-purple-100 text-purple-700',
  Manager: 'bg-blue-100 text-blue-700',
  'Support Agent': 'bg-teal-100 text-teal-700',
}

const ROLES: UserRole[] = ['Admin', 'Manager', 'Support Agent']

const STATUS_STYLES: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Inactive: 'bg-slate-100 text-slate-600',
}

export function Administration() {
  const [activeTab, setActiveTab] = useState<'users' | 'roles' | 'settings'>('users')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All')
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All')
  const [users, setUsers] = useState<any[]>([])
  const [roles, setRoles] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { user: currentUser, can } = useAuth()

  // Add User modal
  const [showAddUserModal, setShowAddUserModal] = useState(false)
  const [newUserForm, setNewUserForm] = useState({ name: '', email: '', username: '', password: '', role: 'Support Agent' as UserRole, department: 'Technical Support' })
  const [addingUser, setAddingUser] = useState(false)
  const [addUserError, setAddUserError] = useState<string | null>(null)

  // Edit User modal
  const [editingUser, setEditingUser] = useState<any | null>(null)
  const [editUserForm, setEditUserForm] = useState({ name: '', department: '' })
  const [savingUser, setSavingUser] = useState(false)
  const [editUserError, setEditUserError] = useState<string | null>(null)

  // Deactivate User modal
  const [deactivatingUser, setDeactivatingUser] = useState<any | null>(null)
  const [deactivateUserLoading, setDeactivateUserLoading] = useState(false)

  // Delete User modal
  const [deletingUser, setDeletingUser] = useState<any | null>(null)
  const [deleteUserLoading, setDeleteUserLoading] = useState(false)
  const [canDeleteUser, setCanDeleteUser] = useState(false)
  const [deleteBlockers, setDeleteBlockers] = useState<string[]>([])

  useEffect(() => {
    async function loadData() {
      try {
        const [usersData, rolesData] = await Promise.all([getUsers(), getRoles()])
        setUsers(usersData)
        setRoles(rolesData)
      } catch (err) {
        setError('Failed to load data: ' + (err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  const handleAddUser = async () => {
    const username = normalizeUsername(newUserForm.username)
    if (!newUserForm.name || !newUserForm.email || !newUserForm.password || !username) {
      setAddUserError('Name, username, email and password are required')
      return
    }
    const usernameProblem = validateUsername(username)
    if (usernameProblem) {
      setAddUserError(usernameProblem)
      return
    }
    if (newUserForm.password.length < 8) {
      setAddUserError('Password must be at least 8 characters long')
      return
    }
    try {
      setAddingUser(true)
      setAddUserError(null)
      if (!(await isUsernameAvailable(username))) {
        setAddUserError('That username is already taken')
        return
      }
      await createManagedUser({
        email: newUserForm.email,
        username,
        password: newUserForm.password,
        name: newUserForm.name,
        role: newUserForm.role,
        department: newUserForm.department,
      })
      await logActivity({
        user_id: currentUser?.id,
        action: 'create',
        target_type: 'user',
        target_title: newUserForm.name,
        details: `Created new user ${username} with role ${newUserForm.role}`,
      })
      const updated = await getUsers()
      setUsers(updated)
      setShowAddUserModal(false)
      setNewUserForm({ name: '', email: '', username: '', password: '', role: 'Support Agent', department: 'Technical Support' })
    } catch (err) {
      console.error('Create user error:', err)
      const errorMsg = err instanceof Error ? err.message : String(err)
      setAddUserError('Failed to create user: ' + errorMsg)
    } finally {
      setAddingUser(false)
    }
  }

  const openEditUser = (user: any) => {
    setEditingUser(user)
    setEditUserForm({ name: user.name || '', department: user.department || '' })
    setEditUserError(null)
  }

  const handleEditUser = async () => {
    if (!editingUser || !editUserForm.name.trim()) {
      setEditUserError('Name is required')
      return
    }
    try {
      setSavingUser(true)
      setEditUserError(null)
      const initials = editUserForm.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
      await updateUser(editingUser.id, {
        name: editUserForm.name,
        department: editUserForm.department,
        initials,
      })
      await logActivity({
        user_id: currentUser?.id,
        action: 'edit',
        target_type: 'user',
        target_id: editingUser.id,
        details: `Updated user profile: ${editUserForm.name}`,
      })
      setUsers(prev => prev.map(u =>
        u.id === editingUser.id ? { ...u, name: editUserForm.name, department: editUserForm.department, initials } : u
      ))
      setEditingUser(null)
    } catch (err) {
      setEditUserError('Failed to save: ' + (err as Error).message)
    } finally {
      setSavingUser(false)
    }
  }

  const handleDeactivateUser = async () => {
    if (!deactivatingUser) return

    if (!can(PERMISSIONS.DEACTIVATE_USERS)) {
      alert('Only an administrator can deactivate accounts.')
      setDeactivatingUser(null)
      return
    }

    // Prevent deactivating yourself
    if (deactivatingUser.id === currentUser?.id) {
      alert('You cannot deactivate your own account')
      setDeactivatingUser(null)
      return
    }

    try {
      setDeactivateUserLoading(true)

      await updateUser(deactivatingUser.id, { status: 'Inactive' })

      await logActivity({
        user_id: currentUser?.id,
        action: 'edit',
        target_type: 'user',
        target_id: deactivatingUser.id,
        target_title: deactivatingUser.name,
        details: `Deactivated user: ${deactivatingUser.name}`,
      })

      // Update local state to show user as Inactive
      setUsers(prev => prev.map(u =>
        u.id === deactivatingUser.id ? { ...u, status: 'Inactive' } : u
      ))
      setDeactivatingUser(null)
    } catch (err) {
      console.error('Deactivation error:', err)
      alert('Failed to deactivate user: ' + (err as Error).message)
    } finally {
      setDeactivateUserLoading(false)
    }
  }

  // Bringing an account back is the safe direction, so unlike deactivation it
  // needs no confirmation modal.
  const handleReactivateUser = async (userId: string, name: string) => {
    if (!can(PERMISSIONS.ACTIVATE_USERS)) {
      alert('Only an administrator can activate accounts.')
      return
    }
    try {
      await updateUser(userId, { status: 'Active' })
      await logActivity({
        user_id: currentUser?.id,
        action: 'edit',
        target_type: 'user',
        target_id: userId,
        target_title: name,
        details: `Reactivated user: ${name}`,
      })
      setUsers(prev => prev.map(u => (u.id === userId ? { ...u, status: 'Active' } : u)))
    } catch (err) {
      console.error('Reactivation error:', err)
      alert('Failed to reactivate this account: ' + (err as Error).message)
    }
  }

  const checkCanDeleteUser = async (userId: string) => {
    try {
      const [docs, versions, approvals, logs, notifications, attachmentRows, openCleanupRows] = await Promise.all([
        supabase.from('documents').select('id', { count: 'exact', head: true }).eq('owner_id', userId),
        supabase.from('document_versions').select('id', { count: 'exact', head: true }).eq('author_id', userId),
        supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('approver_id', userId),
        supabase.from('activity_logs').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        countUploadedAttachments(userId),
        countRegistryRows(userId, 'attachment_cleanup_requests', 'requested_by'),
      ])

      const blockers: string[] = []
      if ((docs.count || 0) > 0) blockers.push(`${docs.count} document(s) they own`)
      if ((versions.count || 0) > 0) blockers.push(`${versions.count} document version(s) they authored`)
      if ((approvals.count || 0) > 0) blockers.push(`${approvals.count} approval(s) they recorded`)
      if ((logs.count || 0) > 0) blockers.push(`${logs.count} activity log(s) naming them`)
      if ((notifications.count || 0) > 0) blockers.push(`${notifications.count} notification(s) addressed to them`)
      if (attachmentRows !== null && attachmentRows > 0) {
        blockers.push(`${attachmentRows} attachment record(s) crediting them as the uploader. Deleting the account would break those records, and the files stay in Storage.`)
      }
      if (openCleanupRows !== null && openCleanupRows > 0) {
        blockers.push(`${openCleanupRows} file cleanup request(s) they opened`)
      }

      setDeleteBlockers(blockers)
      setCanDeleteUser(blockers.length === 0)
    } catch (err) {
      console.error('Failed to check delete eligibility:', err)
      setDeleteBlockers(['The related records could not be checked.'])
      setCanDeleteUser(false)
    }
  }

  const countRegistryRows = async (userId: string, table: string, column: string): Promise<number | null> => {
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq(column, userId)

    // Before the registry migration these tables do not exist, so they block
    // nothing; any other failure stops the deletion instead of guessing.
    if (error) {
      if (isAttachmentsSchemaMissing(error)) return null
      throw error
    }
    return count || 0
  }

  // An account with no attachment records is deleted exactly as before.
  const countUploadedAttachments = (userId: string) =>
    countRegistryRows(userId, 'document_attachments', 'uploaded_by')

  const openDeleteUserModal = async (user: any) => {
    setDeletingUser(user)
    setCanDeleteUser(false)
    setDeleteBlockers([])
    if (user.id === currentUser?.id) {
      setCanDeleteUser(false)
      setDeleteBlockers(['You cannot delete the account you are signed in with.'])
      return
    }
    await checkCanDeleteUser(user.id)
  }

  const handleDeleteUser = async () => {
    if (!deletingUser || !canDeleteUser || deletingUser.id === currentUser?.id) return

    try {
      setDeleteUserLoading(true)

      // The function removes the Auth account and the profile together, and
      // refuses to remove the last active Admin.
      await deleteUserAccount(deletingUser.id)

      await logActivity({
        user_id: currentUser?.id,
        action: 'delete',
        target_type: 'user',
        target_id: deletingUser.id,
        target_title: deletingUser.name,
        details: `Permanently deleted user: ${deletingUser.name}`,
      })

      setUsers(prev => prev.filter(u => u.id !== deletingUser.id))
      setDeletingUser(null)
    } catch (err) {
      console.error('Delete error:', err)
      alert('Failed to delete user: ' + (err as Error).message)
    } finally {
      setDeleteUserLoading(false)
    }
  }

  const handleRoleChange = async (userId: string, roleName: string) => {
    if (!can(PERMISSIONS.ASSIGN_ROLES)) {
      alert('Only an administrator can assign roles.')
      return
    }
    // The database refuses this too; the message just saves the Admin a round trip.
    if (userId === currentUser?.id) {
      alert('You cannot change your own role. Another administrator must do it.')
      return
    }
    try {
      const role = roles.find(r => r.name === roleName)
      if (!role) return
      await updateUser(userId, { role_id: role.id })
      await logActivity({
        user_id: currentUser?.id,
        action: 'edit',
        target_type: 'user',
        target_id: userId,
        details: `Changed user role to ${roleName}`,
      })
      setUsers(prev => prev.map(u =>
        u.id === userId ? { ...u, roles: { name: roleName, permissions: role.permissions } } : u
      ))
    } catch (err) {
      alert('Failed to change role: ' + (err as Error).message)
    }
  }

  const handleToggleStatus = async (userId: string, currentStatus: string) => {
    if (!can(PERMISSIONS.DEACTIVATE_USERS)) {
      alert('Only an administrator can change account status.')
      return
    }
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active'
    try {
      await updateUser(userId, { status: newStatus as UserStatus })
      await logActivity({
        user_id: currentUser?.id,
        action: 'edit',
        target_type: 'user',
        target_id: userId,
        details: `Set user status to ${newStatus}`,
      })
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, status: newStatus } : u))
    } catch (err) {
      console.error('Failed to update status:', err)
      alert('Failed to change account status: ' + (err as Error).message)
    }
  }

  const filteredUsers = users.filter(user => {
    const matchSearch =
      (user.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (user.username || '').toLowerCase().includes(search.toLowerCase()) ||
      (user.email || '').toLowerCase().includes(search.toLowerCase())
    const matchRole = roleFilter === 'All' || user.roles?.name === roleFilter
    const matchStatus = statusFilter === 'All' || user.status === statusFilter
    return matchSearch && matchRole && matchStatus
  })

  return (
    <div className="space-y-5">
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="ml-3 text-sm text-slate-500">Loading administration data...</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Administration</h1>
              <p className="text-sm text-slate-500 mt-0.5">Manage users, roles, and view the fixed system rules</p>
            </div>
            <button
              onClick={() => setShowAddUserModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add User
            </button>
          </div>

          {/* tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200">
            {[
              { id: 'users', label: 'Users', icon: Users, badge: users.length },
              { id: 'roles', label: 'Roles', icon: Shield, badge: roles.length },
              { id: 'settings', label: 'Settings', icon: Settings, badge: null },
            ].map(tab => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${
                    activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {tab.badge !== null && (
                    <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{tab.badge}</span>
                  )}
                </button>
              )
            })}
          </div>

          {/* ── Users Tab ── */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
                <div className="relative flex-1 min-w-48">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
                  <input
                    type="text"
                    placeholder="Search users..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white placeholder:text-slate-400"
                  />
                </div>
                <div className="w-px h-5 bg-slate-200 hidden sm:block" />
                <div className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <div className="relative">
                    <select
                      value={roleFilter}
                      onChange={e => setRoleFilter(e.target.value as any)}
                      className="appearance-none px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white pr-7"
                    >
                      <option value="All">All Roles</option>
                      {ROLES.map(role => <option key={role} value={role}>{role}</option>)}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                  </div>
                  <div className="relative">
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value as any)}
                      className="appearance-none px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white pr-7"
                    >
                      <option value="All">All Status</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <th className="text-left py-3 px-5 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">User</th>
                        <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Role</th>
                        <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Department</th>
                        <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Status</th>
                        <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide hidden md:table-cell">Last Active</th>
                        <th className="py-3 px-3 w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-16 text-center">
                            <Users className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                            <p className="text-sm font-medium text-slate-400">No users found</p>
                            <p className="text-xs text-slate-300 mt-1">Try adjusting your filters</p>
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map(user => (
                          <tr key={user.id} className="border-b border-slate-50 hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center ${user.avatar_color || 'bg-slate-100 text-slate-600'}`}>
                                  {user.initials || user.name?.split(' ').map((n: string) => n[0]).join('') || 'U'}
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-slate-900">{user.name}</p>
                                  <p className="text-xs text-slate-400">@{user.username}</p>
                                  <p className="text-xs text-slate-400">{user.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-3">
                              <select
                                value={user.roles?.name || 'No Role'}
                                onChange={e => handleRoleChange(user.id, e.target.value)}
                                className={`text-[10px] font-semibold px-2 py-1 rounded ${ROLE_STYLES[user.roles?.name] || 'bg-slate-100 text-slate-600'} border-0 cursor-pointer`}
                              >
                                <option value={user.roles?.name || 'No Role'} disabled>
                                  {user.roles?.name || 'No Role'}
                                </option>
                                {ROLES.map(role => <option key={role} value={role}>{role}</option>)}
                              </select>
                            </td>
                            <td className="py-3.5 px-3 text-sm text-slate-600">{user.department}</td>
                            <td className="py-3.5 px-3">
                              <button
                                onClick={() => handleToggleStatus(user.id, user.status)}
                                className={`text-[10px] font-semibold px-2 py-1 rounded hover:opacity-70 transition-opacity ${STATUS_STYLES[user.status]}`}
                                title={user.status === 'Active' ? 'Active — click to deactivate' : 'Inactive — click to reactivate'}
                              >
                                {user.status}
                              </button>
                            </td>
                            <td className="py-3.5 px-3 text-xs text-slate-400 hidden md:table-cell">
                              {user.last_active_at ? new Date(user.last_active_at).toLocaleDateString() : 'Never'}
                            </td>
                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => openEditUser(user)}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Edit user"
                                >
                                  <Edit className="w-4 h-4" />
                                </button>
                                {user.status === 'Inactive' ? (
                                  <button
                                    onClick={() => handleReactivateUser(user.id, user.name)}
                                    disabled={user.id === currentUser?.id}
                                    className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                    title="Reactivate this account"
                                  >
                                    <UserCheck className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => setDeactivatingUser(user)}
                                    disabled={user.id === currentUser?.id}
                                    className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                    title={user.id === currentUser?.id ? "Can't deactivate yourself" : 'Deactivate user'}
                                  >
                                    <UserX className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  onClick={() => openDeleteUserModal(user)}
                                  disabled={user.id === currentUser?.id}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                  title={user.id === currentUser?.id ? "Can't delete yourself" : "Permanently delete user"}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-3 border-t border-slate-100">
                  <span className="text-xs text-slate-400">Showing {filteredUsers.length} of {users.length} users</span>
                </div>
              </div>
            </div>
          )}

          {/* ── Roles Tab ── */}
          {activeTab === 'roles' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                The system has three fixed roles. Their access is defined in code and enforced by the
                database, and is shown here read-only.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {roles.map(role => (
                  <div key={role.id} className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-sm transition-shadow">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center">
                        <Shield className="w-5 h-5 text-purple-600" />
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-1">{role.name}</h3>
                    <p className="text-xs text-slate-500 mb-3">{role.description}</p>
                    <div className="space-y-2 mb-3">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">Permissions</p>
                      <div className="flex flex-wrap gap-1">
                        {(role.permissions || []).slice(0, 3).map((perm: string, i: number) => (
                          <span key={i} className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded">{perm}</span>
                        ))}
                        {(role.permissions || []).length > 3 && (
                          <span className="text-[10px] text-slate-400">+{(role.permissions || []).length - 3} more</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs text-slate-500">{users.filter(u => u.roles?.name === role.name).length} users</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Settings Tab ── */}
          {activeTab === 'settings' && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                <p className="text-sm text-amber-800">
                  These are the rules the system currently runs on. They are fixed in the application and
                  database, not editable from this screen.
                </p>
              </div>

              {/* Project Scope */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  Project Scope
                </h2>
                <ul className="space-y-2 text-sm text-slate-600 list-disc list-inside">
                  <li>One department: Technical Support. All documents, devices, templates and flows belong to it.</li>
                  <li>Three fixed roles: Admin, Manager and Support Agent. Assign them in the Users tab.</li>
                  <li>Managers see and review documents across the department; Support Agents work on their own records.</li>
                </ul>
              </div>

              {/* Fixed System Rules */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                  <Settings className="w-4 h-4" />
                  Fixed System Rules
                </h2>
                <ul className="space-y-2 text-sm text-slate-600 list-disc list-inside">
                  <li>Document types are fixed: SOP, Technical Document, Operational Case, Organizational Information.</li>
                  <li>There is no auto-approval. Every submission waits for a reviewer, and a Manager cannot approve a record they authored.</li>
                  <li>New versions require a version note. Documents are kept until an Admin deletes them; there is no automatic retention.</li>
                  <li>Attachments are stored in a private bucket and limited to 10 MB per file; downloads use short-lived signed URLs.</li>
                  <li>Audit logging is always on and cannot be turned off from the app.</li>
                  <li>Passwords are set by an administrator. There is no self-service password change, reset or two-factor authentication.</li>
                </ul>
              </div>
            </div>
          )}

          {/* ── Add User Modal ── */}
          {showAddUserModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowAddUserModal(false)} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Add New User</h3>
                  <button onClick={() => { setShowAddUserModal(false); setAddUserError(null) }} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {addUserError && (
                  <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3">
                    <p className="text-sm text-red-700">{addUserError}</p>
                  </div>
                )}
                <div className="space-y-3">
                  {[
                    { label: 'Name *', key: 'name', type: 'text', placeholder: 'Full name' },
                    { label: 'Username *', key: 'username', type: 'text', placeholder: 'lowercase, e.g. mostafa' },
                    { label: 'Email *', key: 'email', type: 'email', placeholder: 'email@example.com' },
                    { label: 'Password *', key: 'password', type: 'password', placeholder: 'Minimum 8 characters' },
                    { label: 'Department', key: 'department', type: 'text', placeholder: 'Technical Support' },
                  ].map(field => (
                    <div key={field.key}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{field.label}</label>
                      <input
                        type={field.type}
                        placeholder={field.placeholder}
                        value={(newUserForm as any)[field.key]}
                        onChange={e => setNewUserForm({ ...newUserForm, [field.key]: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Role</label>
                    <select
                      value={newUserForm.role}
                      onChange={e => setNewUserForm({ ...newUserForm, role: e.target.value as UserRole })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ROLES.map(role => <option key={role} value={role}>{role}</option>)}
                    </select>
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      Every account is created here by an Admin; the chosen role is applied immediately.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 mt-6">
                  <button onClick={() => { setShowAddUserModal(false); setAddUserError(null) }} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
                  <button
                    onClick={handleAddUser}
                    disabled={addingUser}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg"
                  >
                    {addingUser ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Adding...</> : 'Add User'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Edit User Modal ── */}
          {editingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setEditingUser(null)} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Edit User</h3>
                  <button onClick={() => setEditingUser(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {editUserError && (
                  <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3">
                    <p className="text-sm text-red-700">{editUserError}</p>
                  </div>
                )}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name *</label>
                    <input
                      type="text"
                      value={editUserForm.name}
                      onChange={e => setEditUserForm({ ...editUserForm, name: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Department</label>
                    <input
                      type="text"
                      value={editUserForm.department}
                      onChange={e => setEditUserForm({ ...editUserForm, department: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
                    <input
                      type="text"
                      value={editingUser.email}
                      disabled
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-400"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">Email cannot be changed here</p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 mt-6">
                  <button onClick={() => setEditingUser(null)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
                  <button
                    onClick={handleEditUser}
                    disabled={savingUser}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg"
                  >
                    {savingUser ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...</> : <><Save className="w-3.5 h-3.5" /> Save Changes</>}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Deactivate User Confirmation Modal ── */}
          {deactivatingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setDeactivatingUser(null)} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-slate-900">Deactivate User?</h3>
                    <p className="text-sm text-slate-500 mt-1">
                      Are you sure you want to deactivate <strong>{deactivatingUser.name}</strong>? 
                      They will no longer be able to log in or access the system.
                    </p>
                  </div>
                </div>
                
                <div className="bg-slate-50 rounded-lg p-3 mb-4">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <Users className="w-4 h-4 text-slate-400" />
                    <span><strong>Email:</strong> {deactivatingUser.email}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 mt-1">
                    <Shield className="w-4 h-4 text-slate-400" />
                    <span><strong>Role:</strong> {deactivatingUser.roles?.name || 'Unknown'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-green-700 mt-2 bg-green-50 rounded px-2 py-1">
                    <span>✓ All user data will be preserved (documents, approvals, logs)</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-blue-700 mt-1 bg-blue-50 rounded px-2 py-1">
                    <span>ℹ️ You can reactivate this user later if needed</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button 
                    onClick={() => setDeactivatingUser(null)} 
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeactivateUser}
                    disabled={deactivateUserLoading}
                    className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
                  >
                    {deactivateUserLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Deactivating...
                      </>
                    ) : (
                      <>
                        <UserX className="w-3.5 h-3.5" />
                        Deactivate User
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Delete User Confirmation Modal ── */}
          {deletingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => {
                setDeletingUser(null)
                setCanDeleteUser(false)
              }} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                    <Trash2 className="w-5 h-5 text-red-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-slate-900">Delete User Permanently?</h3>
                    <p className="text-sm text-slate-500 mt-1">
                      Checking if <strong>{deletingUser.name}</strong> can be deleted...
                    </p>
                  </div>
                </div>
                
                {canDeleteUser === null ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                    <span className="ml-3 text-sm text-slate-500">Checking for related records...</span>
                  </div>
                ) : canDeleteUser ? (
                  <>
                    <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
                      <p className="text-sm font-semibold text-red-900 mb-2">⚠️ Warning: This action is irreversible!</p>
                      <p className="text-xs text-red-700">
                        User <strong>{deletingUser.name}</strong> and all their account data will be permanently deleted from the system.
                      </p>
                    </div>
                    
                    <div className="bg-slate-50 rounded-lg p-3 mb-4">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <Users className="w-4 h-4 text-slate-400" />
                        <span><strong>Email:</strong> {deletingUser.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600 mt-1">
                        <Shield className="w-4 h-4 text-slate-400" />
                        <span><strong>Role:</strong> {deletingUser.roles?.name || 'Unknown'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-green-700 mt-2 bg-green-50 rounded px-2 py-1">
                        <span>✓ No related records found - safe to delete</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
                      <p className="text-sm font-semibold text-yellow-900 mb-2">🚫 Cannot Delete User</p>
                      <p className="text-xs text-yellow-700 mb-3">
                        User <strong>{deletingUser.name}</strong> is still referenced by:
                      </p>
                      <ul className="list-disc pl-5 mb-3 space-y-1">
                        {deleteBlockers.map(blocker => (
                          <li key={blocker} className="text-xs text-yellow-800">{blocker}</li>
                        ))}
                      </ul>
                      <p className="text-xs text-yellow-800 font-medium">
                        💡 <strong>Tip:</strong> Use the Deactivate option instead to prevent login while preserving all data integrity.
                      </p>
                    </div>
                    
                    <div className="bg-slate-50 rounded-lg p-3 mb-4">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <Users className="w-4 h-4 text-slate-400" />
                        <span><strong>Email:</strong> {deletingUser.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600 mt-1">
                        <Shield className="w-4 h-4 text-slate-400" />
                        <span><strong>Role:</strong> {deletingUser.roles?.name || 'Unknown'}</span>
                      </div>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button 
                    onClick={() => {
                      setDeletingUser(null)
                      setCanDeleteUser(false)
                    }}
                    disabled={deleteUserLoading}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  {canDeleteUser && (
                    <button
                      onClick={handleDeleteUser}
                      disabled={deleteUserLoading}
                      className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
                    >
                      {deleteUserLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Deleting...
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Permanently
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
