import React, { useState } from "react";
import {
    View,
    TextInput,
    StatusBar,
    Linking,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    TouchableWithoutFeedback,
    Keyboard,
} from "react-native";
// import { SafeAreaView } from "navifat";
// import AuthController from "../Controllers/AuthController";
// import { Notifications } from "expo";
// import * as Permissions from "expo-permissions";
// import AsyncStorage from "@react-native-community/async-storage";
// import Constants from "../Constants";

const textColor = 'black';

export default function Terms() {

    const [email, setEmail] = useState('');

    //should only show this when signing up

    const termsScreen = () => {
        return (
            <>
                <Text style={{ ...style.mainText, paddingVertical: 0, fontSize: 20 }}>
                  By pressing accept, you accept the terms and conditions and privacy policy found in the links below:
                </Text>
                <TouchableOpacity
                  style={{
                    ...style.button,
                    marginBottom: 10,
                    alignItems: "flex-start",
                  }}
                  onPress={() => Linking.openURL("https://www.chaitheapp.com/terms-and-conditions")}
                >
                  <Text style={{ ...style.buttonText, color: textColor }}>Terms and Conditions</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{
                    ...style.button,
                    marginBottom: 10,
                    margin: 10,
                    alignItems: "flex-start",
                  }}
                  onPress={() => Linking.openURL("https://www.chaitheapp.com/privacy-policy")}
                >
                  <Text style={{ ...style.buttonText, color: textColor }}>Privacy Policy</Text>
                </TouchableOpacity>
        
                <TouchableOpacity style={{ ...style.button, marginBottom: 10, margin: 0 }} >
                  <Text style={style.buttonText}>ACCEPT</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ ...style.button, marginBottom: 10, margin: 0 }}
                //   onPress={() => this.setState({ currentStep: this.stepOne })}
                >
                  <Text style={style.buttonText}>GO BACK</Text>
                </TouchableOpacity>
              </>
        )
    }

    return <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={style.container}>
            {/* <StatusBar backgroundColor={Constants.backgroundColor} barStyle="light-content" /> */}
            {termsScreen()}
        </View>
    </TouchableWithoutFeedback>
}

const style = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    mainText: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        color: textColor,
        fontSize: 23,
    },
    inputView: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        height: 35,
        justifyContent: "center",
    },
    inputText: {
        height: 50,
        fontSize: 18,
        color: textColor,
    },
    buttonText: {
        color: textColor,
        lineHeight: 50,
        fontSize: 18,
    },
    button: {
        marginTop: 30,
        paddingHorizontal: 5,
        marginBottom: 150,
        width: "80%",
        height: 35,
        alignItems: "flex-end",
        justifyContent: "center",
    },
});