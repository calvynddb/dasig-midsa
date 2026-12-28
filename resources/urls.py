from django.urls import path

from . import views

urlpatterns = [
    path("resources/", views.library, name="resource-library"),
    path("resources/<slug:slug>/", views.detail, name="resource-detail"),
    path("resources/download/<int:pk>/", views.download, name="resource-download"),
    path("officers/documents/", views.documents, name="documents"),
    path("officers/documents/new/", views.edit, name="document-new"),
    path("officers/documents/edit/<slug:slug>/", views.edit, name="document-edit"),
    path("officers/documents/download/<int:pk>/", views.download, {"managed": True}, name="document-download"),
    path("officers/documents/<int:pk>/<str:action>/", views.decide, name="document-decision"),
]
