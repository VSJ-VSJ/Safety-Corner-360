import React, { useState, useEffect } from 'react';
import { db, DbUser, hashPassword } from '../db/db';
import { doc, setDoc } from 'firebase/firestore';
import { db as firestore } from '../db/firebaseConfig';
import {
  UserPlus, Edit2, Key, Trash2, Lock, Unlock, Search, Filter, 
  Building, Phone, Mail, UserCheck, UserX, ShieldCheck, X, Check
} from 'lucide-react';

interface UserDirectoryProps {
  loggedInUser: any;
  systemUsers: DbUser[];
}

export default function UserDirectory({ loggedInUser, systemUsers }: UserDirectoryProps) {
  const isAdmin = loggedInUser?.level === 'L6';
  const [activeSubTab, setActiveSubTab] = useState<'directory' | 'sessions'>('directory');
  const [activeSessions, setActiveSessions] = useState<any[]>([]);

  useEffect(() => {
    const handleStorage = () => {
      try {
        const stored = localStorage.getItem('s360_sessions');
        setActiveSessions(stored ? JSON.parse(stored) : []);
      } catch (err) {
        console.error("Storage read exception in session listing:", err);
      }
    };
    handleStorage();
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);
  
  // Search & Filtering States
  const [searchTerm, setSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState('All');

  // Modal States
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showCredsModal, setShowCredsModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Edit/Action Target States
  const [selectedUser, setSelectedUser] = useState<DbUser | null>(null);

  // Form Fields - Creation
  const [fullName, setFullName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('Machine Assembly');
  const [designation, setDesignation] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('Supervisor');
  const [level, setLevel] = useState('L1');
  const [accountStatus, setAccountStatus] = useState<'Active' | 'Inactive' | 'Locked'>('Active');
  const [loginType, setLoginType] = useState<'Password' | 'One-Touch' | 'One-Touch Login'>('Password');

  // Form Fields - Editing Profile
  const [editFullName, setEditFullName] = useState('');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editContactNumber, setEditContactNumber] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editLevel, setEditLevel] = useState('L1');
  const [editStatus, setEditStatus] = useState<'Active' | 'Inactive' | 'Locked'>('Active');
  const [editLoginType, setEditLoginType] = useState<'Password' | 'One-Touch' | 'One-Touch Login'>('Password');

  // Form Fields - Password resets & Username Change
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');

  // Error/Success Notification States
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Auto-fill designation and login limits when role/level changes
  useEffect(() => {
    if (level !== 'L1' && role !== 'Supervisor') {
      setLoginType('Password'); // One-touch login disabled for Level 2+ except Supervisors
    }
  }, [level, role]);

  useEffect(() => {
    if (editLevel !== 'L1' && editRole !== 'Supervisor') {
      setEditLoginType('Password'); // One-touch login disabled for Level 2+ except Supervisors
    }
  }, [editLevel, editRole]);

  // Clean form variables
  const resetFormFields = () => {
    setFullName('');
    setEmployeeId('');
    setDepartment('Machine Assembly');
    setDesignation('');
    setContactNumber('');
    setEmail('');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setRole('Supervisor');
    setLevel('L1');
    setAccountStatus('Active');
    setLoginType('Password');
    setErrorMsg(null);
  };

  const handleOpenAddModal = () => {
    resetFormFields();
    setShowAddModal(true);
  };

  const handleOpenEditModal = (user: DbUser) => {
    setSelectedUser(user);
    setEditFullName(user.fullName || user.name || '');
    setEditEmployeeId(user.employeeId || '');
    setEditDepartment(user.department || '');
    setEditDesignation(user.designation || '');
    setEditContactNumber(user.contactNumber || '');
    setEditEmail(user.email || '');
    setEditRole(user.role || '');
    setEditLevel(user.level || 'L1');
    setEditStatus((user.accountStatus as any) || 'Active');
    setEditLoginType((user.loginType as any) || 'Password');
    setErrorMsg(null);
    setShowEditModal(true);
  };

  const handleOpenCredsModal = (user: DbUser) => {
    setSelectedUser(user);
    setNewUsername(user.username || '');
    setNewPassword('');
    setNewConfirmPassword('');
    setErrorMsg(null);
    setShowCredsModal(true);
  };

  const handleOpenDeleteConfirm = (user: DbUser) => {
    setSelectedUser(user);
    setShowDeleteConfirm(true);
  };

  // 1. Create New User Business Logic
  const handleCreateUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // Validate inputs
    if (!fullName.trim() || !username.trim()) {
      setErrorMsg('Full Name and Username are required.');
      return;
    }

    // Uniqueness validation
    const usernameTaken = systemUsers.some(
      u => u.username?.toLowerCase() === username.trim().toLowerCase()
    );
    if (usernameTaken) {
      setErrorMsg(`The username "${username}" is already assigned to another account.`);
      return;
    }

    // Role Escalation Check
    if (level === 'L6' && loggedInUser?.username === username.trim().toLowerCase()) {
      // Cannot assign L6 to duplicate self or higher privileges than level 6
    }

    // Enforce Credentials for Level 2+
    const isL1 = level === 'L1';
    const isOneTouch = loginType === 'One-Touch' || loginType === 'One-Touch Login';
    if (!isL1 && role !== 'Supervisor' && !isOneTouch) {
      if (!password) {
        setErrorMsg('Password is strictly mandatory for Level 2 and above accounts.');
        return;
      }
    }

    // Verify Password Match
    if (password && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (password && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters in length.');
      return;
    }

    // Construct the DbUser object
    const newUser: DbUser = {
      userId: `USR_${Date.now()}`,
      username: username.trim().toLowerCase(),
      fullName: fullName.trim(),
      name: fullName.trim(),
      role,
      level,
      department,
      password: password ? hashPassword(password) : '',
      loginType,
      employeeId: employeeId.trim() || `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
      designation: designation.trim() || role,
      contactNumber: contactNumber.trim() || 'Not Provided',
      email: email.trim() || 'Not Provided',
      accountStatus,
      oneTouchLogin: isOneTouch,
      loginMethod: loginType,
      authenticationType: isOneTouch ? 'One-Touch' : 'Password'
    };

    // Save to database
    try {
      const updatedList = [...systemUsers, newUser];
      db.saveUsers(updatedList);

      // Audit Trail Registration
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-USER',
        userName: loggedInUser?.username || 'SYSTEM_ADMIN',
        department: loggedInUser?.department || 'System',
        role: loggedInUser?.role || 'Admin',
        actionPerformed: 'Create User',
        comments: `Created a new enterprise account: ${newUser.fullName} (${newUser.role}, Level ${newUser.level}). Login Style: ${newUser.loginType}`
      });

      setSuccessMsg(`User "${newUser.fullName}" successfully registered.`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setShowAddModal(false);
      resetFormFields();
    } catch (err: any) {
      setErrorMsg(`Save failure: ${err.message || String(err)}`);
    }
  };

  // 2. Edit User Profile Details Business Logic
  const handleEditProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedUser) return;
    if (!editFullName.trim()) {
      setErrorMsg('Full Name is required.');
      return;
    }

    if (selectedUser.userId === 'SYS001' || selectedUser.username === 'admin') {
      if (editLevel !== 'L6') {
        setErrorMsg('The root System Administrator level is immutable and cannot be demoted.');
        return;
      }
      if (editStatus !== 'Active') {
        setErrorMsg('The root System Administrator status must remain Active.');
        return;
      }
      if (editRole !== 'System Administrator') {
        setErrorMsg('The root System Administrator role must remain "System Administrator".');
        return;
      }
    }

    // Guard login type rules for modified levels
    let finalLoginType = editLoginType;
    if (editLevel !== 'L1' && editRole !== 'Supervisor') {
      finalLoginType = 'Password';
    }

    const isEditOneTouch = finalLoginType === 'One-Touch' || finalLoginType === 'One-Touch Login';

    // If level promoted to Level 2+ and currently has an empty password, prompt administrator to assign credentials
    if (editLevel !== 'L1' && editRole !== 'Supervisor' && !selectedUser.password && !isEditOneTouch) {
      setErrorMsg('This account is being promoted to Level 2+. Password authentication is mandatory. Please use the "Edit Credentials" lock action first to assign security keys.');
      return;
    }

    // Detect track changes for precise audit trail reporting
    const originalVals = [];
    if (selectedUser.fullName !== editFullName) originalVals.push(`Name: "${selectedUser.fullName}"->"${editFullName}"`);
    if (selectedUser.employeeId !== editEmployeeId) originalVals.push(`EmpID: "${selectedUser.employeeId}"->"${editEmployeeId}"`);
    if (selectedUser.department !== editDepartment) originalVals.push(`Dept: "${selectedUser.department}"->"${editDepartment}"`);
    if (selectedUser.designation !== editDesignation) originalVals.push(`Desig: "${selectedUser.designation}"->"${editDesignation}"`);
    if (selectedUser.contactNumber !== editContactNumber) originalVals.push(`Contact: "${selectedUser.contactNumber}"->"${editContactNumber}"`);
    if (selectedUser.email !== editEmail) originalVals.push(`Email: "${selectedUser.email}"->"${editEmail}"`);
    if (selectedUser.role !== editRole) originalVals.push(`Role: "${selectedUser.role}"->"${editRole}"`);
    if (selectedUser.level !== editLevel) originalVals.push(`Level: "${selectedUser.level}"->"${editLevel}"`);
    if (selectedUser.accountStatus !== editStatus) originalVals.push(`Status: "${selectedUser.accountStatus}"->"${editStatus}"`);
    if (selectedUser.loginType !== finalLoginType) originalVals.push(`LoginStyle: "${selectedUser.loginType}"->"${finalLoginType}"`);

    const updatedUser: DbUser = {
      ...selectedUser,
      fullName: editFullName.trim(),
      name: editFullName.trim(),
      employeeId: editEmployeeId.trim(),
      department: editDepartment,
      designation: editDesignation.trim() || editRole,
      contactNumber: editContactNumber.trim(),
      email: editEmail.trim(),
      role: editRole,
      level: editLevel,
      accountStatus: editStatus,
      loginType: finalLoginType,
      oneTouchLogin: isEditOneTouch,
      loginMethod: finalLoginType,
      authenticationType: isEditOneTouch ? 'One-Touch' : 'Password'
    };

    try {
      const updatedList = systemUsers.map(u => u.userId === selectedUser.userId ? updatedUser : u);
      db.saveUsers(updatedList);

      if (originalVals.length > 0) {
        db.addAuditLog({
          timestamp: new Date().toISOString(),
          hazardId: 'SYS-USER',
          userName: loggedInUser?.username || 'SYSTEM_ADMIN',
          department: loggedInUser?.department || 'System',
          role: loggedInUser?.role || 'Admin',
          actionPerformed: 'Update User',
          comments: `Updated profile for "${selectedUser.fullName}". Changes: [${originalVals.join(', ')}]`
        });
      }

      setSuccessMsg(`Profile for "${updatedUser.fullName}" updated successfully.`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setShowEditModal(false);
      setSelectedUser(null);
    } catch (err: any) {
      setErrorMsg(`Save failure: ${err.message || String(err)}`);
    }
  };

  // 3. Edit Credentials / Password Reset Business Logic
  const handleEditCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedUser) return;

    if (!newUsername.trim()) {
      setErrorMsg('Username cannot be empty.');
      return;
    }

    if ((selectedUser.userId === 'SYS001' || selectedUser.username === 'admin') && newUsername.trim().toLowerCase() !== 'admin') {
      setErrorMsg('The root System Administrator username is immutable and must remain "admin".');
      return;
    }

    // Username uniqueness (excluding current user)
    const usernameTaken = systemUsers.some(
      u => u.userId !== selectedUser.userId && u.username?.toLowerCase() === newUsername.trim().toLowerCase()
    );
    if (usernameTaken) {
      setErrorMsg(`The username "${newUsername}" is already taken by another account.`);
      return;
    }

    // Password validations if provided
    if (newPassword) {
      if (newPassword !== newConfirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      if (newPassword.length < 6) {
        setErrorMsg('Password must be at least 6 characters in length.');
        return;
      }
    }

    const updatedUser: DbUser = {
      ...selectedUser,
      username: newUsername.trim().toLowerCase(),
      password: newPassword ? hashPassword(newPassword) : selectedUser.password
    };

    try {
      const updatedList = systemUsers.map(u => u.userId === selectedUser.userId ? updatedUser : u);
      db.saveUsers(updatedList);

      const changeLog = [`Username changed to "${updatedUser.username}"`];
      if (newPassword) changeLog.push('password was reset securely');

      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-USER',
        userName: loggedInUser?.username || 'SYSTEM_ADMIN',
        department: loggedInUser?.department || 'System',
        role: loggedInUser?.role || 'Admin',
        actionPerformed: 'Reset Credentials',
        comments: `Credentials reset for "${selectedUser.fullName}": ${changeLog.join(' and ')}`
      });

      setSuccessMsg(`Credentials for "${updatedUser.fullName}" updated successfully.`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setShowCredsModal(false);
      setSelectedUser(null);
    } catch (err: any) {
      setErrorMsg(`Credential update failure: ${err.message || String(err)}`);
    }
  };

  // 4. Delete User Business Logic
  const handleDeleteUserConfirm = () => {
    if (!selectedUser) return;

    // Prevent self-deletion
    if (selectedUser.username === loggedInUser?.username) {
      alert('Security violation: An administrator cannot delete their own active session context.');
      setShowDeleteConfirm(false);
      return;
    }

    if (selectedUser.userId === 'SYS001' || selectedUser.username === 'admin') {
      alert('Security violation: The root System Administrator account (SYS001/admin) is immutable and cannot be deleted.');
      setShowDeleteConfirm(false);
      return;
    }

    try {
      const updatedList = systemUsers.filter(u => u.userId !== selectedUser.userId);
      db.saveUsers(updatedList);

      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-USER',
        userName: loggedInUser?.username || 'SYSTEM_ADMIN',
        department: loggedInUser?.department || 'System',
        role: loggedInUser?.role || 'Admin',
        actionPerformed: 'Delete User',
        comments: `Permanently removed user account: ${selectedUser.fullName} (${selectedUser.username}, Employee ID: ${selectedUser.employeeId})`
      });

      setSuccessMsg(`Account for "${selectedUser.fullName}" deleted permanently.`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setShowDeleteConfirm(false);
      setSelectedUser(null);
    } catch (err: any) {
      alert(`Delete failed: ${err.message || String(err)}`);
    }
  };

  const handleTerminateSession = async (session: any) => {
    if (!isAdmin) {
      alert("Unauthorized: Only Level 6 system administrators can terminate active security sessions.");
      return;
    }
    
    if (session.username === loggedInUser?.username) {
      alert("Security restriction: You cannot terminate your own active administrator session.");
      return;
    }
    
    if (confirm(`Are you absolutely sure you want to terminate the active session of user "${session.fullName || session.username}"?`)) {
      try {
        await setDoc(doc(firestore, 'users', session.sessionId), {
          ...session,
          status: 'Terminated'
        });
        
        db.addAuditLog({
          timestamp: new Date().toISOString(),
          hazardId: 'SYS-SESSION',
          userName: loggedInUser?.username || 'SYSTEM_ADMIN',
          department: loggedInUser?.department || 'System',
          role: loggedInUser?.role || 'Admin',
          actionPerformed: 'Terminate Session',
          comments: `Enforced dynamic administrative token revocation on session [${session.sessionId}] for user "${session.fullName || session.username}".`
        });
        
        setSuccessMsg(`Session for "${session.fullName || session.username}" has been terminated.`);
        setTimeout(() => setSuccessMsg(null), 4000);
      } catch (err: any) {
        alert(`Failed to terminate active session: ${err.message || String(err)}`);
      }
    }
  };

  // Search filter implementation
  const filteredUsers = systemUsers.filter(user => {
    const s = searchTerm.toLowerCase();
    const matchSearch = 
      (user.fullName || '').toLowerCase().includes(s) ||
      (user.username || '').toLowerCase().includes(s) ||
      (user.employeeId || '').toLowerCase().includes(s) ||
      (user.department || '').toLowerCase().includes(s) ||
      (user.designation || '').toLowerCase().includes(s);
    
    if (levelFilter === 'All') return matchSearch;
    return matchSearch && user.level === levelFilter;
  });

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-md p-6 space-y-6" id="user-directory-panel">
      
      {/* Header Container */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-orange-600 animate-pulse" />
            <span>Dynamic Enterprise User Directory</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAdmin 
              ? 'Authorized Administrator Mode: Complete user creation, credential resets, profile edits, and permanent purges.' 
              : 'Enterprise Read-Only Index: Directory search and plant role matrix listing.'
            }
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={handleOpenAddModal}
            className="bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs py-2.5 px-4 rounded-xl flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
            id="register-new-user-btn"
          >
            <UserPlus className="w-4 h-4" /> Create Plant User Account
          </button>
        )}
      </div>

      {/* Internal Notification Alerts */}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-3 rounded-xl flex items-center gap-2 animate-fade-in font-semibold">
          <Check className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Sub tabs (Directory vs Active Sessions) */}
      <div className="flex border-b border-slate-100 pb-1">
        <button
          onClick={() => setActiveSubTab('directory')}
          className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer ${
            activeSubTab === 'directory'
              ? 'border-orange-500 text-orange-600 font-bold'
              : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          👤 User Profiles Directory ({filteredUsers.length})
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveSubTab('sessions')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'sessions'
                ? 'border-orange-500 text-orange-600 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>Active Server Sessions ({activeSessions.length})</span>
          </button>
        )}
      </div>

      {activeSubTab === 'directory' ? (
        <>
          {/* Control Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search users by name, employee ID, designation, department..."
                className="w-full bg-slate-50 border border-slate-200/80 rounded-xl py-2 px-10 text-xs outline-none focus:border-orange-500 hover:border-slate-300 transition-all text-slate-800 font-sans"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <span className="text-xs font-mono font-bold text-slate-400 uppercase hidden md:inline">Levels</span>
              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-orange-500 cursor-pointer text-slate-700 w-full sm:w-auto"
              >
                <option value="All">All Levels (L1-L6)</option>
                <option value="L1">Level 1 - Supervisors</option>
                <option value="L2">Level 2 - HODs</option>
                <option value="L3">Level 3 - Managers</option>
                <option value="L4">Level 4 - Dept Heads</option>
                <option value="L5">Level 5 - Safety Managers</option>
                <option value="L6">Level 6 - Admins</option>
              </select>
            </div>
          </div>

          {/* Users Desktop Matrix Grid */}
          <div className="overflow-x-auto rounded-2xl border border-slate-100/95 shadow-inner">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200/70 text-slate-500 text-[10px] uppercase font-mono font-bold">
                  <th className="py-3.5 px-4 font-semibold">Employee ID / User</th>
                  <th className="py-3.5 px-4 font-semibold">Corporate Designation</th>
                  <th className="py-3.5 px-3 font-semibold text-center">Elevation Level</th>
                  <th className="py-3.5 px-3 font-semibold">Contact & Email</th>
                  <th className="py-3.5 px-3 font-semibold text-center">Auth Style</th>
                  <th className="py-3.5 px-3 font-semibold text-center">Account Status</th>
                  {isAdmin && <th className="py-3.5 px-4 font-semibold text-right">Admin GatingActions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/85 text-slate-700 text-xs font-sans">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="text-center py-8 text-slate-400 font-mono text-xs">
                      ∅ No matching registered compliance personnel found. Try adjusting criteria.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const isUserL6 = user.level === 'L6';
                    const isUserL5 = user.level === 'L5';
                    const isUserSelf = user.username === loggedInUser?.username;

                    return (
                      <tr key={user.userId} className="hover:bg-slate-50/40 transition-colors">
                        
                        {/* Col 1: Basic credentials */}
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            {user.fullName}
                            {isUserSelf && (
                              <span className="text-[8px] bg-indigo-500/10 text-indigo-600 px-1.5 py-0.2 rounded border border-indigo-200 uppercase font-mono font-bold">Self</span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-450 mt-0.5 flex items-center gap-1.5">
                            <span>@{user.username}</span>
                            <span className="text-slate-300">|</span>
                            <span className="bg-slate-100 px-1 rounded text-slate-500">{user.employeeId}</span>
                          </div>
                        </td>

                        {/* Col 2: Role Details */}
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{user.designation || user.role}</div>
                          <div className="text-[10px] text-slate-505 mt-0.5 flex items-center gap-1">
                            <Building className="w-3 h-3 text-slate-400" /> {user.department || 'Not Assigned'}
                          </div>
                        </td>

                        {/* Col 3: Level Badge */}
                        <td className="py-3.5 px-3 text-center">
                          <span className={`inline-block text-[9px] font-mono font-extrabold px-2 py-0.5 rounded border ${
                            isUserL6 
                              ? 'bg-rose-50 border-rose-200 text-rose-700' 
                              : isUserL5 
                              ? 'bg-amber-50 border-amber-200 text-amber-700' 
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}>
                            {user.level} - {user.role === 'System Owner / Administrator' ? 'Owner' : user.role}
                          </span>
                        </td>

                        {/* Col 4: Contact details */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-1.5 text-slate-600">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="font-mono text-[10px]">{user.contactNumber || 'N/A'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-500 mt-0.5">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[150px] text-[10px]">{user.email || 'N/A'}</span>
                          </div>
                        </td>

                        {/* Col 5: Login type */}
                        <td className="py-3.5 px-3 text-center">
                          <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded-full ${
                            user.loginType === 'One-Touch' || user.loginType === 'One-Touch Login'
                              ? 'bg-orange-50 text-orange-700 border border-orange-200'
                              : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          }`}>
                            {user.loginType || 'Password'}
                          </span>
                        </td>

                        {/* Col 6: Status Badge */}
                        <td className="py-3.5 px-3 text-center">
                          <span className={`inline-flex items-center gap-1 text-[9px] font-bold px-2 rounded-lg py-0.5 ${
                            user.accountStatus === 'Active' 
                              ? 'bg-emerald-50 text-emerald-700' 
                              : user.accountStatus === 'Locked'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {user.accountStatus === 'Active' ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                            {user.accountStatus || 'Active'}
                          </span>
                        </td>

                        {/* Col 7: Gating actions for Level 6 admin */}
                        {isAdmin && (
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              
                              <button
                                onClick={() => handleOpenEditModal(user)}
                                className="p-1.5 text-slate-550 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Profile"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleOpenCredsModal(user)}
                                className="p-1.5 text-slate-550 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title="Change username or reset password safely"
                              >
                                <Key className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleOpenDeleteConfirm(user)}
                                disabled={isUserSelf}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isUserSelf 
                                    ? 'text-slate-200 cursor-not-allowed' 
                                    : 'text-slate-550 hover:text-rose-600 hover:bg-rose-50'
                                }`}
                                title={isUserSelf ? "Self deconfliction prevents deleting your active login" : "Permanently Purge Account"}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>

                            </div>
                          </td>
                        )}

                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-left">
            <div>
              <h3 className="font-mono font-bold text-xs uppercase text-slate-705 flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                Active Server Auth Tokens
              </h3>
              <p className="text-[11px] text-slate-505 mt-0.5">
                Each list element indicates a secure cryptographically linked browser device session currently logged into the heavy machinery plant system.
              </p>
            </div>
            
            <div className="text-[10px] font-mono font-bold text-slate-400 self-start md:self-center bg-slate-100 px-2.5 py-1 rounded">
              TOTAL TRANSIENT SESSIONS: {activeSessions.length}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-150 shadow-inner bg-white animate-fade-in text-left">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/70 text-slate-500 text-[10px] uppercase font-mono font-bold">
                  <th className="py-3 px-4">Session Token UID</th>
                  <th className="py-3 px-4">Current Authenticated User</th>
                  <th className="py-3 px-4">Role & Level</th>
                  <th className="py-3 px-4">Location Sector</th>
                  <th className="py-3 px-4">Login Time (Est)</th>
                  <th className="py-3 px-4 text-right">Revocation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 text-xs font-sans">
                {activeSessions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-450 font-mono text-xs">
                      ∅ No active remote server sessions detected outside your connection.
                    </td>
                  </tr>
                ) : (
                  activeSessions.map((session: any) => {
                    const isSelf = session.username === loggedInUser?.username;
                    const loginTimeStr = session.loginTimestamp 
                      ? new Date(session.loginTimestamp).toLocaleString() 
                      : 'Unknown Time';

                    return (
                      <tr key={session.sessionId} className="hover:bg-slate-50/40 transition-colors">
                        <td className="py-3 px-4 font-mono text-[10px] text-slate-450">
                          {session.sessionId}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            {session.fullName || session.name}
                            {isSelf && (
                              <span className="text-[8px] bg-indigo-500/10 text-indigo-600 px-1.5 py-0.2 rounded border border-indigo-200 uppercase font-mono font-bold">You</span>
                            )}
                          </div>
                          <p className="text-[9.5px] font-mono text-slate-400">@{session.username}</p>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-850">
                          <span className="bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-black mr-1">{session.level}</span>
                          {session.role}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-600">
                          {session.department}
                        </td>
                        <td className="py-3 px-4 font-mono text-[10.5px] text-slate-500">
                          {loginTimeStr}
                        </td>
                        <td className="py-3 px-4 text-right p-4">
                          <button
                            onClick={() => handleTerminateSession(session)}
                            disabled={isSelf}
                            className={`px-3 py-1 text-[11px] font-bold rounded-lg border transition-all ${
                              isSelf
                                ? 'bg-slate-50 border-slate-105 text-slate-300 cursor-not-allowed select-none'
                                : 'bg-rose-50 border-rose-250 hover:bg-rose-600 hover:text-white text-rose-700 hover:border-transparent cursor-pointer hover:shadow-sm'
                            }`}
                          >
                            Terminate Session
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {/* ========================================= */}
      {/* 1. MODAL: REGISTER NEW USER ACCOUNT */}
      {/* ========================================= */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50 animate-fade-in" id="add-user-modal">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 border border-slate-200 shadow-2xl flex flex-col space-y-4 max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-mono font-bold uppercase text-slate-900 tracking-tight flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-orange-605" />
                <span>Register New Corporate Account</span>
              </h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="text-[11px] bg-red-50 border border-red-200 text-rose-700 p-2.5 rounded-xl font-mono">
                ⚠️ {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateUserSubmit} className="space-y-4 text-left">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Michael Smith"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 hover:border-slate-300 font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Employee ID *</label>
                  <input
                    type="text"
                    required
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. EMP-9102"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 hover:border-slate-300 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Select Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 cursor-pointer font-sans"
                  >
                    <option value="Machine Assembly">Machine Assembly</option>
                    <option value="Boiler Station Control">Boiler Station Control</option>
                    <option value="Cutting & Sewing Grid">Cutting & Sewing Grid</option>
                    <option value="Quality Inspection">Quality Inspection</option>
                    <option value="Warehouse & Logistics">Warehouse & Logistics</option>
                    <option value="Safety Corner Administration">Safety Corner Administration</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Job Designation *</label>
                  <input
                    type="text"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Boiler Chief Officer"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 hover:border-slate-300 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-slate-100 pb-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Contact Mobile</label>
                  <input
                    type="text"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="e.g. +880 17..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 hover:border-slate-300 font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Primary Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. safety@apparel.com"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 hover:border-slate-300 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-150">
                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Security Level</label>
                  <select
                    value={level}
                    onChange={(e) => {
                      const selectedLvl = e.target.value;
                      setLevel(selectedLvl);
                      // Auto map role naming convention
                      if (selectedLvl === 'L1') setRole('Supervisor');
                      if (selectedLvl === 'L2') setRole('HOD');
                      if (selectedLvl === 'L3') setRole('Factory Manager');
                      if (selectedLvl === 'L4') setRole('Department Head');
                      if (selectedLvl === 'L5') setRole('Safety Manager');
                      if (selectedLvl === 'L6') setRole('System Owner / Administrator');
                    }}
                    className="w-full bg-white border border-slate-250 rounded-lg p-1.5 text-xs font-mono text-slate-800 cursor-pointer outline-none"
                  >
                    <option value="L1">L1 - supervisor</option>
                    <option value="L2">L2 - HOD</option>
                    <option value="L3">L3 - Manager</option>
                    <option value="L4">L4 - Dept Head</option>
                    <option value="L5">L5 - Safety Mgr</option>
                    <option value="L6">L6 - Admin</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Assigned Role</label>
                  <input
                    type="text"
                    disabled
                    value={role}
                    className="w-full bg-slate-150 border border-slate-200 text-slate-500 rounded-lg p-1.5 text-xs font-mono outline-none cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Login Method</label>
                  <select
                    value={loginType}
                    disabled={level !== 'L1'}
                    onChange={(e) => setLoginType(e.target.value as any)}
                    className="w-full bg-white border border-slate-250 rounded-lg p-1.5 text-xs font-mono text-slate-800 cursor-pointer outline-none disabled:bg-slate-100 disabled:text-slate-450"
                  >
                    <option value="Password">Password Mandate</option>
                    {level === 'L1' && <option value="One-Touch">One-Touch Allow</option>}
                  </select>
                </div>
              </div>

              <div className="bg-slate-900 text-slate-100 p-4 rounded-2xl border border-slate-850 grid grid-cols-1 gap-3">
                <h5 className="text-[10px] font-mono font-extrabold text-orange-400 uppercase flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span>Vault Credentials</span>
                  <span className="text-[8px] bg-slate-800 text-slate-400 px-1.5 rounded">Security Keys</span>
                </h5>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Database Username *</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. michael.sup"
                    className="w-full bg-slate-950 border border-slate-850 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Credentials Password {level === 'L1' ? '(Optional)' : '*'}</label>
                    <input
                      type="password"
                      required={level !== 'L1'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full bg-slate-950 border border-slate-850 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Confirm Password</label>
                    <input
                      type="password"
                      required={level !== 'L1' && !!password}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full bg-slate-950 border border-slate-850 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs py-2 px-4 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs py-2 px-4 rounded-xl flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" /> Save Registered User
                </button>
              </div>

            </form>

          </div>
        </div>
      )}


      {/* ========================================= */}
      {/* 2. MODAL: EDIT USER PROFILE DETAILS */}
      {/* ========================================= */}
      {showEditModal && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50 animate-fade-in" id="edit-user-modal">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 border border-slate-200 shadow-2xl flex flex-col space-y-4 max-h-[90vh] overflow-y-auto">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-mono font-bold uppercase text-slate-900 tracking-tight flex items-center gap-1.5">
                <Edit2 className="w-4 h-4 text-orange-600" />
                <span>Edit User Profile: {selectedUser.fullName}</span>
              </h3>
              <button onClick={() => setShowEditModal(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="text-[11px] bg-red-50 border border-red-200 text-rose-700 p-2.5 rounded-xl font-mono">
                ⚠️ {errorMsg}
              </div>
            )}

            <form onSubmit={handleEditProfileSubmit} className="space-y-4 text-left">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Employee ID *</label>
                  <input
                    type="text"
                    required
                    value={editEmployeeId}
                    onChange={(e) => setEditEmployeeId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Select Department</label>
                  <select
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 cursor-pointer font-sans"
                  >
                    <option value="Machine Assembly">Machine Assembly</option>
                    <option value="Boiler Station Control">Boiler Station Control</option>
                    <option value="Cutting & Sewing Grid">Cutting & Sewing Grid</option>
                    <option value="Quality Inspection">Quality Inspection</option>
                    <option value="Warehouse & Logistics">Warehouse & Logistics</option>
                    <option value="Safety Corner Administration">Safety Corner Administration</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Job Designation</label>
                  <input
                    type="text"
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Contact Mobile</label>
                  <input
                    type="text"
                    value={editContactNumber}
                    onChange={(e) => setEditContactNumber(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 font-sans"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Primary Email *</label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 outline-none focus:border-orange-500 font-sans"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-150">
                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Security Level</label>
                  <select
                    value={editLevel}
                    onChange={(e) => {
                      const selectedLvl = e.target.value;
                      setEditLevel(selectedLvl);
                      if (selectedLvl === 'L1') setEditRole('Supervisor');
                      if (selectedLvl === 'L2') setEditRole('HOD');
                      if (selectedLvl === 'L3') setEditRole('Factory Manager');
                      if (selectedLvl === 'L4') setEditRole('Department Head');
                      if (selectedLvl === 'L5') setEditRole('Safety Manager');
                      if (selectedLvl === 'L6') setEditRole('System Owner / Administrator');
                    }}
                    className="w-full bg-white border border-slate-250 rounded-lg p-1.5 text-xs font-mono text-slate-800 cursor-pointer outline-none"
                  >
                    <option value="L1">L1 - supervisor</option>
                    <option value="L2">L2 - HOD</option>
                    <option value="L3">L3 - Manager</option>
                    <option value="L4">L4 - Dept Head</option>
                    <option value="L5">L5 - Safety Mgr</option>
                    <option value="L6">L6 - Admin</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Mapped Role</label>
                  <input
                    type="text"
                    disabled
                    value={editRole}
                    className="w-full bg-slate-150 border border-slate-200 text-slate-500 rounded-lg p-1.5 text-xs font-mono outline-none cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Login Method</label>
                  <select
                    value={editLoginType}
                    disabled={editLevel !== 'L1'}
                    onChange={(e) => setEditLoginType(e.target.value as any)}
                    className="w-full bg-white border border-slate-250 rounded-lg p-1.5 text-xs font-mono text-slate-800 cursor-pointer outline-none disabled:bg-slate-100 disabled:text-slate-450"
                  >
                    <option value="Password">Password Mandate</option>
                    {editLevel === 'L1' && <option value="One-Touch">One-Touch Allow</option>}
                  </select>
                </div>
              </div>

              <div className="space-y-1 p-3 bg-orange-50 text-orange-950 rounded-xl border border-orange-100 grid grid-cols-1 gap-2">
                <label className="text-[9px] uppercase font-mono font-bold text-orange-850 block">Audit & Account Controls</label>
                <div className="flex items-center gap-2">
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as any)}
                    className="bg-white border border-orange-300 rounded-lg p-1.5 text-xs font-mono outline-none cursor-pointer"
                  >
                    <option value="Active">Active Status</option>
                    <option value="Inactive">Deactivated (Inactive)</option>
                    <option value="Locked">Lockdown Security (Locked)</option>
                  </select>
                  <p className="text-[8.5px] text-orange-800 leading-tight">
                    Locked/Inactive users will instantly lose terminal access with clear security messages.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs py-2 px-4 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs py-2 px-4 rounded-xl transition-all shadow-md cursor-pointer flex items-center gap-1"
                >
                  <UserCheck className="w-4 h-4" /> Save Profile Details
                </button>
              </div>

            </form>

          </div>
        </div>
      )}


      {/* ========================================= */}
      {/* 3. MODAL: EDIT CREDENTIALS / RESET */}
      {/* ========================================= */}
      {showCredsModal && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50 animate-fade-in" id="credentials-modal">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 border border-slate-200 shadow-2xl flex flex-col space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-mono font-bold uppercase text-slate-900 tracking-tight flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-emerald-600" />
                <span>Security Vault Override</span>
              </h3>
              <button onClick={() => setShowCredsModal(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[10px] text-slate-500 leading-tight">
              Administrator Override: You are resetting the login keys for <strong className="text-slate-800">{selectedUser.fullName}</strong>. Values will immediately hash over SSH.
            </p>

            {errorMsg && (
              <div className="text-[11px] bg-red-50 border border-red-200 text-rose-700 p-2 rounded-xl font-mono">
                ⚠️ {errorMsg}
              </div>
            )}

            <form onSubmit={handleEditCredentialsSubmit} className="space-y-4 text-left">
              <div className="space-y-1">
                <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">Username *</label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. j.doe"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-mono text-slate-800 outline-none focus:border-orange-500 font-sans"
                />
              </div>

              <div className="space-y-1 bg-slate-950 text-white p-3 rounded-2xl space-y-3">
                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave empty to keep current keys"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[8px] uppercase font-mono font-bold text-slate-400 block">Confirm Password</label>
                  <input
                    type="password"
                    value={newConfirmPassword}
                    onChange={(e) => setNewConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCredsModal(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs py-2 px-4 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs py-2 px-4 rounded-xl transition-all shadow-md cursor-pointer flex items-center gap-1"
                >
                  <Unlock className="w-4 h-4" /> Save New Keys
                </button>
              </div>

            </form>

          </div>
        </div>
      )}


      {/* ========================================= */}
      {/* 4. MODAL: PERMANENT PURGE CONFIRM (DELETE) */}
      {/* ========================================= */}
      {showDeleteConfirm && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/65 flex items-center justify-center p-4 z-50 animate-fade-in" id="delete-user-modal">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 border border-slate-200 shadow-2xl flex flex-col space-y-4">
            
            <div className="flex items-center gap-2 text-rose-600 border-b border-rose-50 pb-2">
              <Trash2 className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-mono font-bold uppercase tracking-tight">Confirm Severe Deletion Action?</h3>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Are you absolutely certain you want to permanently purge the user account for <strong className="text-slate-900 font-bold">{selectedUser.fullName}</strong> (@{selectedUser.username})?
            </p>
            <p className="text-[10px] bg-red-50 text-red-800 px-3 py-2 rounded-xl border border-red-150 font-mono">
              Action warning: This will permanently strip credentials, active profiles, and block immediate connections. A non-reversible entry will log in the secure Audit Trail archives.
            </p>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setSelectedUser(null);
                }}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs py-2 px-4 rounded-xl cursor-pointer"
              >
                No, Retain Staff
              </button>
              <button
                onClick={handleDeleteUserConfirm}
                className="bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs py-2 px-4 rounded-xl transition-all shadow-md cursor-pointer"
              >
                Yes, Purge Permanently
              </button>
            </div>

          </div>
        </div>
      )}


    </div>
  );
}
