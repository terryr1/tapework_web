import Color from 'color';
import React, { useEffect, useState } from 'react';
import { Alert, Modal, StyleSheet, View } from 'react-native';
import { BoldText } from './text';

type Props = {
    modalVisible: boolean;
    updateModalVisible: Function;
    onComplete: Function;
};

const recorderColor = '#FF2400' //#FC3158;

const RecordCountdownModal = (props: Props) => {
    const [count, setCount] = useState(0);

    useEffect(() => {
        console.log('in use effect updated');
        if (!props.modalVisible) return;
        console.log('count updated');
 
        if (count === 1) {
            const timer = setTimeout(() => {
                props.onComplete?.();
                props.updateModalVisible(false);
            }, 1000);

            return () => clearTimeout(timer);
        }

        const timer = setTimeout(() => {
            setCount(c => c - 1);
        }, 1000);


        return () => clearTimeout(timer);
    }, [count]);

    useEffect(() => {
        console.log('modal visible changed');
        if (props.modalVisible) { 
            console.log('setting count to 3');
            setCount(3); // or 30, whatever you want
        }
    }, [props.modalVisible]);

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
                    <BoldText style={styles.textStyle}>{count}</BoldText>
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
        fontSize: 32
    },
    modalText: {
        marginBottom: 15,
        textAlign: 'center',
        color: 'white'
    },
});

export default RecordCountdownModal;