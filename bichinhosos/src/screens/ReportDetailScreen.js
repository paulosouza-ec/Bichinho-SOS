import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  SectionList,
  KeyboardAvoidingView,
  Platform,
  Share,
  Modal,
  ScrollView,
} from 'react-native';
import { MaterialIcons, FontAwesome, Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { reportService, mediaService } from '../services/database';
import moment from 'moment';
import 'moment/locale/pt-br';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ReportBadges from '../components/ReportBadges';
import ResolutionCard from '../components/ResolutionCard';
import UserAvatar from '../components/UserAvatar';
import LeafletMap from '../components/LeafletMap';
import {
  getMarkerColor,
  hasValidCoordinates,
  openInExternalMaps,
} from '../utils/location';


moment.locale('pt-br');

const DetailVideoPlayer = ({ uri }) => {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.muted = false;
    videoPlayer.volume = 1.0;
  });

  return (
    <VideoView
      player={player}
      style={styles.media}
      contentFit="contain"
      nativeControls
    />
  );
};

const statusMap = {
  pending: { text: 'Pendente', color: '#f39c12' },
  in_progress: { text: 'Em Andamento', color: '#9b59b6' },
  resolved: { text: 'Resolvido', color: '#2ecc71' },
  invalid: { text: 'Inválido', color: '#e74c3c' }
};

// Componente base para evitar repetição de código
const BaseComment = ({ item, user, onReply, onEdit, onDelete, editingComment, editCommentText, setEditCommentText, handleEditComment, children }) => (
  <>
    <UserAvatar uri={item.user_avatar} size={40} style={styles.authorAvatar} />
    <View style={styles.commentContent}>
      <View style={styles.commentHeader}>
        <Text style={styles.authorName}>{item.user_name}</Text>
        <Text style={styles.commentDate}>{moment(item.created_at).fromNow()}</Text>
      </View>
      
      {editingComment === item.id ? (
          <View>
              <TextInput
                  style={styles.editInput}
                  value={editCommentText}
                  onChangeText={setEditCommentText}
                  multiline autoFocus
              />
              <View style={styles.editButtons}>
                  <TouchableOpacity onPress={() => onEdit(null)}>
                      <Text style={styles.editButtonText}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleEditComment}>
                      <Text style={[styles.editButtonText, { color: '#27ae60' }]}>Salvar</Text>
                  </TouchableOpacity>
              </View>
          </View>
      ) : (
          <Text style={styles.commentText}>{item.content}</Text>
      )}
      
      {editingComment !== item.id && (
          <View style={styles.commentFooter}>
              <TouchableOpacity onPress={onReply}>
                  <Text style={styles.footerActionText}>Responder</Text>
              </TouchableOpacity>
              {item.user_id === user.id && (
                  <>
                      <Text style={styles.footerSeparator}>·</Text>
                      <TouchableOpacity onPress={() => onEdit(item)}>
                          <Text style={styles.footerActionText}>Editar</Text>
                      </TouchableOpacity>
                      <Text style={styles.footerSeparator}>·</Text>
                      <TouchableOpacity onPress={() => onDelete(item.id)}>
                          <Text style={[styles.footerActionText, { color: '#e74c3c' }]}>Excluir</Text>
                      </TouchableOpacity>
                  </>
              )}
          </View>
      )}
      {children}
    </View>
  </>
);


const ReportDetailScreen = ({ route, navigation }) => {
  const { report: initialReport, user } = route.params;
  const insets = useSafeAreaInsets();
  
  // States
  const [report, setReport] = useState(initialReport);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(initialReport.likes_count || 0);
  const [replyingTo, setReplyingTo] = useState(null);
  const [commentLoading, setCommentLoading] = useState(false);
  const [editingComment, setEditingComment] = useState(null);
  const [editCommentText, setEditCommentText] = useState('');
  const [expandedComments, setExpandedComments] = useState([]);
  const [canEditReport, setCanEditReport] = useState(false);
  const [editTimeExpired, setEditTimeExpired] = useState(false);
  const [isAgency, setIsAgency] = useState(user?.user_type === 'agency');
  const [actionLoading, setActionLoading] = useState(false);
  const [agencyNotes, setAgencyNotes] = useState([]);
  const [newAgencyNote, setNewAgencyNote] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);
  const [resolutionModalStatus, setResolutionModalStatus] = useState(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolutionPhotoUri, setResolutionPhotoUri] = useState(null);
  const [uploadingResolutionPhoto, setUploadingResolutionPhoto] = useState(false);


const refreshReport = useCallback(async () => {
      try {
          const fullReportData = await reportService.getReportById(report.id); 
          setReport(fullReportData);
      } catch (error) {
          console.error("Erro ao recarregar a denúncia:", error);
      }
  }, [report.id]);


  const handleStatusUpdate = async (newStatus, resolutionPayload = {}) => {
    setActionLoading(true);
    try {
      const updatedReport = await reportService.updateReportStatus(
        report.id,
        newStatus,
        resolutionPayload
      );
      setReport((prev) => ({ ...prev, ...updatedReport }));
      Alert.alert('Sucesso', 'O status da denúncia foi atualizado.');
      return true;
    } catch (error) {
      Alert.alert('Erro', error.message);
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const openResolutionModal = (targetStatus) => {
    setResolutionNote('');
    setResolutionPhotoUri(null);
    setResolutionModalStatus(targetStatus);
  };

  const closeResolutionModal = () => {
    if (actionLoading || uploadingResolutionPhoto) return;
    setResolutionModalStatus(null);
    setResolutionNote('');
    setResolutionPhotoUri(null);
  };

  const handlePickResolutionPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Permita acesso à galeria para anexar uma foto de conclusão.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.7,
    });

    if (result.canceled) return;

    try {
      setUploadingResolutionPhoto(true);
      const uploaded = await mediaService.uploadMedia(result.assets[0]);
      setResolutionPhotoUri(uploaded.media_url);
    } catch (error) {
      Alert.alert('Erro no Upload', error.message || 'Não foi possível enviar a foto.');
    } finally {
      setUploadingResolutionPhoto(false);
    }
  };

  const handleConfirmResolution = async () => {
    const trimmedNote = resolutionNote.trim();
    if (!trimmedNote && !resolutionPhotoUri) {
      Alert.alert(
        'Atenção',
        'Informe uma nota ou anexe uma foto de conclusão pública para finalizar o caso.'
      );
      return;
    }

    const ok = await handleStatusUpdate(resolutionModalStatus, {
      resolutionNote: trimmedNote,
      resolutionPhotoUri,
    });
    if (ok) {
      setResolutionModalStatus(null);
      setResolutionNote('');
      setResolutionPhotoUri(null);
    }
  };

  const renderAgencyActions = () => {
    if (!isAgency) return null;

    const isAssignedToMe = report.assigned_agency_id === user.id;

    // Se o status for PENDENTE, mostra o botão para assumir
    if (report.status === 'pending') {
        return (
            <View style={styles.agencyActionsContainer}>
                <Text style={styles.agencyActionsTitle}>Painel da Agência</Text>
                <TouchableOpacity 
                    style={[styles.actionButton, styles.claimButton]} 
                    onPress={() => handleStatusUpdate('in_progress')}
                    disabled={actionLoading}>
                    <MaterialIcons name="assignment-ind" size={20} color="#fff" />
                    {actionLoading ? <ActivityIndicator color="#fff" style={{marginLeft: 10}}/> : <Text style={styles.actionButtonText}>Assumir Caso</Text>}
                </TouchableOpacity>
            </View>
        );
    }
    
    // Se estiver EM ANDAMENTO e for da agência logada, mostra as opções de gerenciamento
    if (report.status === 'in_progress' && isAssignedToMe) {
        return (
            <View style={styles.agencyActionsContainer}>
                <Text style={styles.agencyActionsTitle}>Você está tratando este caso</Text>
                <View style={styles.buttonRow}>
                    <TouchableOpacity 
                        style={[styles.actionButton, styles.resolveButton, {flex: 1}]} 
                        onPress={() => openResolutionModal('resolved')}
                        disabled={actionLoading}>
                        <MaterialIcons name="check-circle" size={20} color="#fff" />
                        <Text style={styles.actionButtonText}>Resolver</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.actionButton, styles.invalidButton, {flex: 1, marginLeft: 10}]} 
                        onPress={() => openResolutionModal('invalid')}
                        disabled={actionLoading}>
                        <MaterialIcons name="cancel" size={20} color="#fff" />
                        <Text style={styles.actionButtonText}>Invalidar</Text>
                    </TouchableOpacity>
                </View>
                <TouchableOpacity 
                    style={[styles.actionButton, styles.dropButton]} 
                    onPress={() => handleStatusUpdate('pending')}
                    disabled={actionLoading}>
                    <MaterialIcons name="undo" size={20} color="#34495e" />
                     {actionLoading ? <ActivityIndicator color="#34495e" style={{marginLeft: 10}}/> : <Text style={[styles.actionButtonText, { color: '#34495e' }]}>Liberar Caso</Text>}
                </TouchableOpacity>
            </View>
        );
    }
    return null;
  };

  const handleAddAgencyNote = async () => {
    const trimmed = newAgencyNote.trim();
    if (!trimmed) return;
    setNoteLoading(true);
    try {
      const createdNote = await reportService.addAgencyNote(report.id, user.id, trimmed);
      setAgencyNotes((prev) => [createdNote, ...prev]);
      setNewAgencyNote('');
    } catch (error) {
      Alert.alert('Erro', error.message || 'Não foi possível adicionar a nota interna.');
    } finally {
      setNoteLoading(false);
    }
  };

  const renderAgencyNotesSection = () => {
    if (!isAgency) return null;

    return (
      <View style={styles.agencyNotesContainer}>
        <View style={styles.agencyNotesHeader}>
          <View style={styles.agencyNotesTitleRow}>
            <MaterialIcons name="lock" size={18} color="#2c3e50" />
            <Text style={styles.agencyNotesTitle}>Notas Internas da Agência</Text>
          </View>
          <View style={styles.privateBadge}>
            <Text style={styles.privateBadgeText}>Privado</Text>
          </View>
        </View>

        <View style={styles.noteInputRow}>
          <TextInput
            style={styles.noteInput}
            placeholder="Registrar observação interna..."
            placeholderTextColor="#95a5a6"
            value={newAgencyNote}
            onChangeText={setNewAgencyNote}
            multiline
          />
          <TouchableOpacity
            style={[styles.noteAddButton, (!newAgencyNote.trim() || noteLoading) && styles.noteAddButtonDisabled]}
            onPress={handleAddAgencyNote}
            disabled={!newAgencyNote.trim() || noteLoading}
          >
            {noteLoading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <MaterialIcons name="add-comment" size={20} color="#fff" />
            )}
          </TouchableOpacity>
        </View>

        {agencyNotes.length === 0 ? (
          <Text style={styles.emptyNotesText}>Nenhuma nota interna registrada ainda.</Text>
        ) : (
          agencyNotes.map((note) => (
            <View key={note.id} style={styles.noteItem}>
              <View style={styles.noteItemHeader}>
                <Text style={styles.noteAuthor}>{note.user_name || 'Agência'}</Text>
                <Text style={styles.noteDate}>{moment(note.created_at).fromNow()}</Text>
              </View>
              <Text style={styles.noteContent}>{note.content}</Text>
            </View>
          ))
        )}
      </View>
    );
  };


  const commentSections = useMemo(() => {
    const rootComments = [];
    const repliesMap = new Map();

    comments.forEach(comment => {
      if (comment.parent_id) {
        if (!repliesMap.has(comment.parent_id)) {
          repliesMap.set(comment.parent_id, []);
        }
        repliesMap.get(comment.parent_id).push(comment);
      } else {
        rootComments.push(comment);
      }
    });
    
    rootComments.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return rootComments.map(root => {
        const replies = (repliesMap.get(root.id) || []).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        return {
            rootComment: root,
            data: expandedComments.includes(root.id) ? replies : [],
        };
    });
  }, [comments, expandedComments]);

  const toggleReplies = (commentId) => {
    setExpandedComments(current =>
      current.includes(commentId)
        ? current.filter(id => id !== commentId)
        : [...current, commentId]
    );
  };

  useEffect(() => {
    loadData();
  }, [report.id]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (route.params?.updatedReport) setReport(route.params.updatedReport);
    });
    return unsubscribe;
  }, [navigation, route.params?.updatedReport]);

  useEffect(() => {
    checkEditPermission();
  }, [report, user]);

  const checkEditPermission = () => {
    const isAuthor = Boolean(
      user && (report.is_owner || (report.user_id && report.user_id === user.id))
    );
    if (!isAuthor) {
      setCanEditReport(false);
      return;
    }
    const createdAt = new Date(report.created_at);
    const now = new Date();
    const oneHourInMilliseconds = 60 * 60 * 1000;
    const timeExpired = now - createdAt > oneHourInMilliseconds;
    
    setCanEditReport(isAuthor && !timeExpired);
    setEditTimeExpired(timeExpired);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [isLiked, count, commentsData, notesData] = await Promise.all([
        reportService.checkUserLike(report.id, user.id),
        reportService.getLikesCount(report.id),
        reportService.getComments(report.id),
        isAgency ? reportService.getAgencyNotes(report.id) : Promise.resolve([]),
      ]);
      setLiked(isLiked);
      setLikesCount(count);
      setComments(commentsData || []);
      setAgencyNotes(notesData || []);
    } catch (error) {
      Alert.alert('Erro', 'Não foi possível carregar os dados.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    setCommentLoading(true);
    try {
      const parentId = replyingTo ? (replyingTo.parent_id || replyingTo.id) : null;
      const newCommentData = await reportService.addComment(report.id, user.id, newComment, parentId);
      if (parentId && !expandedComments.includes(parentId)) {
        toggleReplies(parentId);
      }
      setComments(prev => [...prev, newCommentData]);
      setNewComment('');
      setReplyingTo(null);
    } catch (error) {
      Alert.alert('Erro', error.message);
    } finally {
      setCommentLoading(false);
    }
  };

  const handleEditComment = async () => {
    if (!editCommentText.trim() || !editingComment) return;
    try {
      const updated = await reportService.editComment(report.id, editingComment, user.id, editCommentText);
      setComments(prev => prev.map(c => c.id === editingComment ? { ...c, content: updated.content } : c));
      setEditingComment(null);
      setEditCommentText('');
    } catch (error) {
      Alert.alert('Erro', error.message);
    }
  };
  
  const confirmDeleteComment = (commentId) => {
    Alert.alert('Excluir Comentário', 'Tem certeza?', [
      { text: 'Cancelar' },
      { text: 'Excluir', style: 'destructive', onPress: () => handleDeleteComment(commentId) },
    ]);
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await reportService.deleteComment(report.id, commentId, user.id);
      setComments(prev => prev.filter(c => c.id !== commentId));
    } catch (error) {
      Alert.alert('Erro', error.message);
    }
  };

  const handleLike = async () => {
    try {
      const result = await reportService.likeReport(report.id, user.id);
      setLiked(result.liked);
      setLikesCount(prev => (result.liked ? prev + 1 : prev - 1));
    } catch (error) {
      Alert.alert('Erro', error.message);
    }
  };

  const onShare = async () => {
    try {
      await Share.share({
        message: `Confira esta denúncia: ${report.title}\n\n${report.description}`,
      });
    } catch (error) {
      Alert.alert(error.message);
    }
  };

  const handleEditReport = () => {
    if (editTimeExpired) {
      Alert.alert('Tempo Expirado', 'O tempo para editar esta denúncia expirou (limite de 1 hora).');
      return;
    }
    
    if (canEditReport) {
      navigation.navigate('Report', { user, reportToEdit: report });
    }
  };

  const handleEdit = (comment) => {
    if (comment === null) {
      setEditingComment(null);
      setEditCommentText('');
    } else {
      setEditingComment(comment.id);
      setEditCommentText(comment.content);
    }
  };

  const renderRootComment = ({ section }) => {
    const { rootComment } = section;
    const replyCount = comments.filter(c => c.parent_id === rootComment.id).length;
    const isExpanded = expandedComments.includes(rootComment.id);

    return (
        <View style={styles.commentContainer}>
            <BaseComment
                item={rootComment}
                user={user}
                onReply={() => setReplyingTo(rootComment)}
                onEdit={handleEdit}
                onDelete={confirmDeleteComment}
                editingComment={editingComment}
                editCommentText={editCommentText}
                setEditCommentText={setEditCommentText}
                handleEditComment={handleEditComment}
            >
              {replyCount > 0 && (
                  <TouchableOpacity style={styles.repliesToggle} onPress={() => toggleReplies(rootComment.id)}>
                      <View style={styles.replyLine} />
                      <Text style={styles.repliesToggleText}>
                          {isExpanded ? 'Ocultar respostas' : `Ver as ${replyCount} respostas`}
                      </Text>
                  </TouchableOpacity>
              )}
            </BaseComment>
        </View>
    );
  };
  
  const renderReply = ({ item }) => (
    <View style={[styles.commentContainer, { marginLeft: 30 }]}>
      <BaseComment
        item={item}
        user={user}
        onReply={() => setReplyingTo(item)}
        onEdit={handleEdit}
        onDelete={confirmDeleteComment}
        editingComment={editingComment}
        editCommentText={editCommentText}
        setEditCommentText={setEditCommentText}
        handleEditComment={handleEditComment}
      />
    </View>
  );
  
  const renderListHeader = () => (
    <>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <UserAvatar
            uri={report.is_anonymous ? null : report.user_avatar}
            size={40}
            style={styles.authorAvatar}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.authorName}>
              {report.is_anonymous
                ? report.is_owner
                  ? 'Anônimo (Você)'
                  : 'Anônimo'
                : report.user_name || 'Usuário'}
            </Text>
            <Text style={styles.reportDate}>{moment(report.created_at).format('DD [de] MMMM, YYYY [às] HH:mm')}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusMap[report.status]?.color || '#7f8c8d' }]}>
            <Text style={styles.statusBadgeText}>{statusMap[report.status]?.text}</Text>
          </View>
        </View>
        <Text style={styles.reportTitle}>{report.title}</Text>

        <ReportBadges category={report.category} urgency={report.urgency} size="md" />

        {report.status === 'in_progress' && report.agency_name && (
            <View style={styles.infoRow}>
                <MaterialIcons name="security" size={16} color="#7f8c8d" />
                <Text style={styles.infoText}>Tratado por: {report.agency_name}</Text>
            </View>
        )}
        {report.location && (
          <View style={styles.infoRow}>
            <MaterialIcons name="location-on" size={16} color="#7f8c8d" />
            <Text style={styles.infoText}>{report.location}</Text>
          </View>
        )}
        {hasValidCoordinates(report) && (
          <View style={styles.mapSection}>
            <View style={styles.mapSectionHeader}>
              <View style={styles.mapSectionTitleRow}>
                <MaterialIcons name="map" size={17} color="#27ae60" />
                <Text style={styles.mapSectionTitle}>Localização no Mapa</Text>
              </View>
              <TouchableOpacity
                style={styles.openMapsButton}
                onPress={() =>
                  openInExternalMaps(report.latitude, report.longitude, report.title)
                }
                activeOpacity={0.8}
              >
                <MaterialIcons name="directions" size={16} color="#27ae60" />
                <Text style={styles.openMapsButtonText}>Abrir rota</Text>
              </TouchableOpacity>
            </View>
            <LeafletMap
              mode="view"
              initialCenter={{
                latitude: Number(report.latitude),
                longitude: Number(report.longitude),
              }}
              initialZoom={16}
              markers={[
                {
                  id: report.id,
                  latitude: Number(report.latitude),
                  longitude: Number(report.longitude),
                  color: getMarkerColor(report),
                  urgency: report.urgency,
                  status: report.status,
                  isSelected: true,
                },
              ]}
              focusLocation={{
                latitude: Number(report.latitude),
                longitude: Number(report.longitude),
                zoom: 16,
                ts: `${report.id}-${report.latitude}-${report.longitude}`,
              }}
              style={styles.detailMap}
            />
          </View>
        )}
        <Text style={styles.reportDescription}>{report.description}</Text>
        {report.photo_uri && (
          <View style={styles.mediaContainer}>
            {report.media_type === 'video' ? (
              <DetailVideoPlayer uri={report.photo_uri} />
            ) : (
              <Image source={{ uri: report.photo_uri }} style={styles.media} resizeMode="cover" />
            )}
          </View>
        )}

        <ResolutionCard report={report} />

        {/* CORREÇÃO: CHAMADA DA FUNÇÃO DE AÇÕES DA AGÊNCIA */}
        {renderAgencyActions()}
        {renderAgencyNotesSection()}

        <View style={styles.cardFooter}>
          <TouchableOpacity style={styles.footerButton} onPress={handleLike}>
            <FontAwesome name={liked ? "heart" : "heart-o"} size={22} color={liked ? "#e74c3c" : "#7f8c8d"} />
            <Text style={styles.footerButtonText}>{likesCount}</Text>
          </TouchableOpacity>
          <View style={styles.footerButton}>
            <MaterialIcons name="comment" size={22} color="#7f8c8d" />
            <Text style={styles.footerButtonText}>{comments.length}</Text>
          </View>
          <TouchableOpacity style={styles.footerButton} onPress={onShare}>
            <MaterialIcons name="share" size={22} color="#7f8c8d" />
            <Text style={styles.footerButtonText}>Compartilhar</Text>
          </TouchableOpacity>
        </View>
      </View>
      <Text style={[styles.sectionTitle, { marginHorizontal: 20, marginTop: 10 }]}>Comentários</Text>
    </>
  );

  if (loading) {
    return <ActivityIndicator size="large" color="#27ae60" style={{ flex: 1, backgroundColor: '#f8f9fa' }} />;
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}>
          <Ionicons name="arrow-back" size={26} color="#2c3e50" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Detalhes</Text>
        {canEditReport && (
          <TouchableOpacity 
            onPress={handleEditReport}
            style={styles.headerButton}
          >
            <MaterialIcons name="edit" size={24} color="#2c3e50" />
          </TouchableOpacity>
        )}
      </View>
      
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <SectionList
          sections={commentSections}
          keyExtractor={(item) => item.id.toString()}
          renderSectionHeader={renderRootComment}
          renderItem={renderReply}
          ListHeaderComponent={renderListHeader}
          ListEmptyComponent={<View style={styles.emptyContainer}><Text style={styles.emptyText}>Seja o primeiro a comentar!</Text></View>}
          contentContainerStyle={{ paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
          stickySectionHeadersEnabled={false}
        />
        
        <View style={[styles.commentInputBar, { paddingBottom: insets.bottom || 10 }]}>
          {replyingTo && (
            <View style={styles.replyingToContainer}>
              <Text style={styles.replyingToText}>Respondendo a {replyingTo.user_name}</Text>
              <TouchableOpacity onPress={() => setReplyingTo(null)}>
                <MaterialIcons name="close" size={18} color="#e74c3c" />
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.commentInputContainer}>
            <TextInput
              style={styles.commentInput}
              placeholder="Adicione um comentário..."
              placeholderTextColor="#888"
              value={newComment}
              onChangeText={setNewComment}
              multiline
            />
            <TouchableOpacity style={styles.sendButton} onPress={handleAddComment} disabled={commentLoading}>
              {commentLoading ? <ActivityIndicator size="small" color="#fff" /> : <MaterialIcons name="send" size={22} color="#fff" />}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(resolutionModalStatus)}
        transparent
        animationType="fade"
        onRequestClose={closeResolutionModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalHeader}>
                <View
                  style={[
                    styles.modalIconBadge,
                    {
                      backgroundColor:
                        resolutionModalStatus === 'resolved' ? '#eafaf1' : '#fdecea',
                    },
                  ]}
                >
                  <MaterialIcons
                    name={resolutionModalStatus === 'resolved' ? 'check-circle' : 'cancel'}
                    size={24}
                    color={resolutionModalStatus === 'resolved' ? '#27ae60' : '#e74c3c'}
                  />
                </View>
                <View style={styles.modalHeaderText}>
                  <Text style={styles.modalTitle}>
                    {resolutionModalStatus === 'resolved'
                      ? 'Resolver denúncia'
                      : 'Invalidar denúncia'}
                  </Text>
                  <Text style={styles.modalSubtitle}>
                    Parecer público visível na denúncia e enviado ao autor.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={closeResolutionModal}
                  disabled={actionLoading || uploadingResolutionPhoto}
                >
                  <MaterialIcons name="close" size={22} color="#7f8c8d" />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalFieldLabel}>Nota de conclusão pública</Text>
              <TextInput
                style={styles.modalTextArea}
                placeholder={
                  resolutionModalStatus === 'resolved'
                    ? 'Ex: Animal resgatado e encaminhado para atendimento veterinário...'
                    : 'Ex: Endereço não encontrado ou denúncia em duplicidade...'
                }
                placeholderTextColor="#95a5a6"
                value={resolutionNote}
                onChangeText={setResolutionNote}
                multiline
                maxLength={600}
              />

              <Text style={styles.modalFieldLabel}>Foto de conclusão (opcional)</Text>
              {resolutionPhotoUri ? (
                <View style={styles.modalPhotoPreviewBox}>
                  <Image
                    source={{ uri: resolutionPhotoUri }}
                    style={styles.modalPhotoPreview}
                    resizeMode="cover"
                  />
                  <View style={styles.modalPhotoActions}>
                    <TouchableOpacity
                      style={styles.modalPhotoChip}
                      onPress={handlePickResolutionPhoto}
                      disabled={uploadingResolutionPhoto || actionLoading}
                    >
                      <MaterialIcons name="edit" size={14} color="#2c3e50" />
                      <Text style={styles.modalPhotoChipText}>Trocar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.modalPhotoChip, styles.modalPhotoRemoveChip]}
                      onPress={() => setResolutionPhotoUri(null)}
                      disabled={uploadingResolutionPhoto || actionLoading}
                    >
                      <MaterialIcons name="delete-outline" size={14} color="#c0392b" />
                      <Text style={[styles.modalPhotoChipText, { color: '#c0392b' }]}>
                        Remover
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.modalPhotoPicker}
                  onPress={handlePickResolutionPhoto}
                  disabled={uploadingResolutionPhoto || actionLoading}
                  activeOpacity={0.8}
                >
                  {uploadingResolutionPhoto ? (
                    <ActivityIndicator color="#27ae60" />
                  ) : (
                    <>
                      <MaterialIcons name="add-a-photo" size={22} color="#27ae60" />
                      <Text style={styles.modalPhotoPickerText}>Anexar foto do desfecho</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              <View style={styles.modalActionsRow}>
                <TouchableOpacity
                  style={styles.modalCancelButton}
                  onPress={closeResolutionModal}
                  disabled={actionLoading || uploadingResolutionPhoto}
                >
                  <Text style={styles.modalCancelText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalConfirmButton,
                    resolutionModalStatus === 'resolved'
                      ? styles.resolveButton
                      : styles.invalidButton,
                    (actionLoading || uploadingResolutionPhoto) && styles.modalButtonDisabled,
                  ]}
                  onPress={handleConfirmResolution}
                  disabled={actionLoading || uploadingResolutionPhoto}
                >
                  {actionLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.modalConfirmText}>
                      {resolutionModalStatus === 'resolved'
                        ? 'Confirmar resolução'
                        : 'Confirmar invalidação'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 15,
    paddingHorizontal: 10,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50' },
  headerButton: { padding: 5, width: 34, alignItems: 'center' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginVertical: 8,
    marginHorizontal: 10,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  authorAvatar: {
    marginRight: 10,
  },
  authorName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  reportDate: { fontSize: 12, color: '#7f8c8d' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, marginLeft: 10 },
  statusBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  reportTitle: { fontSize: 18, fontWeight: 'bold', color: '#34495e', marginBottom: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  infoText: { fontSize: 14, color: '#7f8c8d', marginLeft: 8, flex: 1 },
  reportDescription: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 15 },
  mediaContainer: { width: '100%', height: 220, borderRadius: 12, marginVertical: 10, backgroundColor: '#e0e0e0', overflow: 'hidden' },
  media: { width: '100%', height: '100%' },
  
  // --- NOVOS ESTILOS PARA PAINEL DA AGÊNCIA ---
  agencyActionsContainer: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  agencyActionsTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: '#34495e',
      marginBottom: 15,
      textAlign: 'center',
  },
  actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      borderRadius: 8,
      marginBottom: 10,
      elevation: 2,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.2,
      shadowRadius: 1.5,
  },
  actionButtonText: {
      color: '#fff',
      fontSize: 15,
      fontWeight: 'bold',
      marginLeft: 10,
  },
  buttonRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
  },
  claimButton: {
      backgroundColor: '#3498db', // Azul para "Assumir"
  },
  resolveButton: {
      backgroundColor: '#2ecc71', // Verde para "Resolver"
  },
  invalidButton: {
      backgroundColor: '#e74c3c', // Vermelho para "Invalidar"
  },
  dropButton: {
      backgroundColor: '#ecf0f1',
      borderWidth: 1,
      borderColor: '#bdc3c7',
      elevation: 0,
  },
  agencyNotesContainer: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  agencyNotesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  agencyNotesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  agencyNotesTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginLeft: 6,
  },
  privateBadge: {
    backgroundColor: '#eef2f7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  privateBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#576574',
  },
  noteInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  noteInput: {
    flex: 1,
    backgroundColor: '#f4f6f8',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#2c3e50',
    maxHeight: 90,
  },
  noteAddButton: {
    marginLeft: 8,
    backgroundColor: '#2c3e50',
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  noteAddButtonDisabled: {
    opacity: 0.5,
  },
  emptyNotesText: {
    fontSize: 13,
    color: '#95a5a6',
    fontStyle: 'italic',
    marginBottom: 8,
  },
  noteItem: {
    backgroundColor: '#f8f9fa',
    borderLeftWidth: 3,
    borderLeftColor: '#2c3e50',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  noteItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  noteAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2c3e50',
  },
  noteDate: {
    fontSize: 11,
    color: '#7f8c8d',
  },
  noteContent: {
    fontSize: 13,
    color: '#34495e',
    lineHeight: 18,
  },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: 1, borderTopColor: '#f0f0f0', paddingTop: 10, marginTop: 5 },
  footerButton: { flexDirection: 'row', alignItems: 'center' },
  footerButtonText: { marginLeft: 6, fontSize: 13, color: '#7f8c8d', fontWeight: '500' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', paddingHorizontal: 20, marginBottom: 10 },
  commentContainer: { flexDirection: 'row', padding: 10, },
  commentContent: { flex: 1 },
  commentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  commentDate: { fontSize: 12, color: '#7f8c8d' },
  commentText: { marginTop: 4, fontSize: 14, color: '#34495e', lineHeight: 20 },
  commentFooter: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  footerActionText: { fontSize: 12, fontWeight: 'bold', color: '#7f8c8d' },
  footerSeparator: { marginHorizontal: 8, color: '#ccc' },
  repliesToggle: { flexDirection: 'row', alignItems: 'center', marginTop: 15 },
  replyLine: { height: 1, width: 25, backgroundColor: '#ccc', marginRight: 10 },
  repliesToggleText: { fontSize: 13, color: '#7f8c8d', fontWeight: '500' },
  editInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, backgroundColor: '#f8f9fa', fontSize: 14, marginTop: 5 },
  editButtons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  editButtonText: { fontSize: 13, fontWeight: 'bold', marginLeft: 15, color: '#7f8c8d' },
  emptyContainer: { alignItems: 'center', padding: 40 },
  emptyText: { color: '#888', fontSize: 16 },
  commentInputBar: { backgroundColor: '#fff', paddingTop: 10, paddingHorizontal: 15, borderTopWidth: 1, borderTopColor: '#e0e0e0' },
  commentInputContainer: { flexDirection: 'row', alignItems: 'center' },
  commentInput: { flex: 1, backgroundColor: '#f0f2f5', borderRadius: 22, paddingHorizontal: 15, paddingVertical: Platform.OS === 'ios' ? 12 : 8, fontSize: 15, maxHeight: 100, color: '#333' },
  sendButton: { marginLeft: 10, backgroundColor: '#27ae60', width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  replyingToContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#e9f5f8', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, marginBottom: 8 },
  replyingToText: { fontSize: 13, color: '#3498db' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    maxHeight: '85%',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  modalHeaderText: {
    flex: 1,
    marginRight: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 2,
    lineHeight: 16,
  },
  modalFieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#34495e',
    marginBottom: 6,
  },
  modalTextArea: {
    backgroundColor: '#f4f6f8',
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: '#2c3e50',
    minHeight: 96,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  modalPhotoPicker: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#cbd5e1',
    borderRadius: 12,
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc',
    marginBottom: 16,
  },
  modalPhotoPickerText: {
    marginLeft: 8,
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  modalPhotoPreviewBox: {
    marginBottom: 16,
  },
  modalPhotoPreview: {
    width: '100%',
    height: 150,
    borderRadius: 12,
    backgroundColor: '#e0e0e0',
  },
  modalPhotoActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    gap: 8,
  },
  modalPhotoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f2f5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modalPhotoRemoveChip: {
    backgroundColor: '#fdecea',
  },
  modalPhotoChipText: {
    marginLeft: 4,
    fontSize: 12,
    fontWeight: '600',
    color: '#2c3e50',
  },
  modalActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  modalCancelButton: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#ecf0f1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: '#34495e',
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalConfirmButton: {
    flex: 1.4,
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalButtonDisabled: {
    opacity: 0.6,
  },
  mapSection: {
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e9ec',
    backgroundColor: '#f8fafb',
    overflow: 'hidden',
  },
  mapSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eef1f4',
  },
  mapSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mapSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2c3e50',
  },
  openMapsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#eafaf1',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  openMapsButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#27ae60',
  },
  detailMap: {
    width: '100%',
    height: 190,
  },
});

export default ReportDetailScreen;