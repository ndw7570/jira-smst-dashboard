from rest_framework import serializers
from rest_framework.utils import model_meta
from core.constants.soft_delete import MODE_ALL, SOFT_DELETE_MODE_PARAM


def should_hide_soft_delete_fields(request) -> bool:
    if request is None:
        return True
    return request.query_params.get(SOFT_DELETE_MODE_PARAM) != MODE_ALL


class BaseSerializer(serializers.ModelSerializer):
    EXCLUDE_FIELDS = []
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        hide = should_hide_soft_delete_fields(self.context.get('request'))
        for field in self.EXCLUDE_FIELDS:
            if hide:
                self.fields.pop(field, None)
            elif field in self.fields:
                self.fields[field].read_only = True

    def update(self, instance, validated_data):
        relations = model_meta.get_field_info(instance).relations
        many = {}
        for name, value in validated_data.items():
            if name in relations and relations[name].to_many:
                many[name] = value
            else:
                setattr(instance, name, value)
        instance.save()
        for name, value in many.items():
            getattr(instance, name).set(value)
        return instance

    class Meta:
        abstract = True


class SoftDeleteSerializer(BaseSerializer):
    EXCLUDE_FIELDS = ['is_deleted']





class BasePlainSerializer(serializers.Serializer):
    EXCLUDE_FIELDS = []
    def to_representation(self, instance):
        data = super().to_representation(instance)

        if should_hide_soft_delete_fields(self.context.get('request')):
            for field in self.EXCLUDE_FIELDS:
                data.pop(field, None)

        return data


class SoftDeletePlainSerializer(BasePlainSerializer):
    EXCLUDE_FIELDS = ['is_deleted']
