import Color from 'color';
import React from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { BoldText } from './text';

type Props = {
    modalVisible: boolean;
    updateModalVisible: Function;
    onNewRecording: Function;
    onRecordOverClip: Function;
};

const recorderColor = '#FF2400' //#FC3158;

const RecordModal = (props: Props) => {
    return (
        <Modal
            animationType="slide"
            transparent={true}
            visible={props.modalVisible}
            onRequestClose={() => {
                Alert.alert('Modal has been closed.');
                props.updateModalVisible(!props.modalVisible);
            }}>
            <View style={styles.centeredView}>
                <View style={styles.modalView}>
                    <Pressable
                        style={[styles.button, styles.buttonClose]}
                        onPress={() => {props.onNewRecording(); props.updateModalVisible(!props.modalVisible)}}>
                        <BoldText style={styles.textStyle}>New Recording</BoldText>
                    </Pressable>
                    <Pressable
                        style={[styles.button, styles.buttonClose]}
                        onPress={() => {props.onRecordOverClip(); props.updateModalVisible(!props.modalVisible)}}>
                        <BoldText style={styles.textStyle}>Record over current clip</BoldText>
                    </Pressable>
                    <Pressable
                        style={[styles.button, styles.buttonClose]}
                        onPress={() => props.updateModalVisible(!props.modalVisible)}>
                        <BoldText style={styles.textStyle}>Cancel</BoldText>
                    </Pressable>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    centeredView: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalView: {
        margin: 20,
        backgroundColor: recorderColor,
        borderRadius: 20,
        padding: 15,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: 0.25,
        shadowRadius: 4,
        elevation: 5,
    },
    button: {
        borderRadius: 10,
        padding: 10,
        margin: 10,
        elevation: 2,
    },
    buttonOpen: {
        backgroundColor: '#F194FF',
    },
    buttonClose: {
        backgroundColor: Color(recorderColor).lighten(.1).hex(),
    },
    textStyle: {
        color: 'white',
        fontWeight: 'bold',
        textAlign: 'center',
    },
    modalText: {
        marginBottom: 15,
        textAlign: 'center',
        color: 'white'
    },
});

export default RecordModal;